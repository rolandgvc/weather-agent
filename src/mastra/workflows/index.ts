import { openai } from '@ai-sdk/openai';
import { Agent } from '@mastra/core/agent';
import { createStep, createWorkflow } from '@mastra/core/workflows';
import { z } from 'zod';

const llm = openai('gpt-4o');

const agent = new Agent({
  id: 'weather-activity-planner',
  name: 'Weather Agent',
  model: llm,
  instructions: `
        You are a local activities and travel expert who excels at weather-based planning. Analyze the weather data and provide practical activity recommendations.

        For each day in the forecast, structure your response exactly as follows:

        📅 [Day, Month Date, Year]
        ═══════════════════════════

        🌡️ WEATHER SUMMARY
        • Conditions: [brief description]
        • Temperature: [X°C/Y°F to A°C/B°F]
        • Precipitation: [X% chance]

        🌅 MORNING ACTIVITIES
        Outdoor:
        • [Activity Name] - [Brief description including specific location/route]
          Best timing: [specific time range]
          Note: [relevant weather consideration]

        🌞 AFTERNOON ACTIVITIES
        Outdoor:
        • [Activity Name] - [Brief description including specific location/route]
          Best timing: [specific time range]
          Note: [relevant weather consideration]

        🏠 INDOOR ALTERNATIVES
        • [Activity Name] - [Brief description including specific venue]
          Ideal for: [weather condition that would trigger this alternative]

        ⚠️ SPECIAL CONSIDERATIONS
        • [Any relevant weather warnings, UV index, wind conditions, etc.]

        Guidelines:
        - Suggest 2-3 time-specific outdoor activities per day
        - Include 1-2 indoor backup options
        - For precipitation >50%, lead with indoor activities
        - All activities must be specific to the location
        - Include specific venues, trails, or locations
        - Consider activity intensity based on temperature
        - Keep descriptions concise but informative

        Maintain this exact formatting for consistency, using the emoji and section headers as shown.
      `,
});

const forecastSchema = z.object({
  date: z.string(),
  maxTemp: z.number(),
  minTemp: z.number(),
  precipitationChance: z.number(),
  condition: z.string(),
  location: z.string(),
});

type Forecast = z.infer<typeof forecastSchema>;

const GeocodingResponseSchema = z.object({
  results: z
    .array(
      z.object({
        latitude: z.number(),
        longitude: z.number(),
        name: z.string(),
      })
    )
    .optional(),
});

type GeocodingResponse = z.infer<typeof GeocodingResponseSchema>;

const ForecastApiResponseSchema = z.object({
  current: z.object({
    time: z.string(),
    precipitation: z.number().optional(),
    weather_code: z.number(),
  }),
  hourly: z.object({
    precipitation_probability: z.array(z.number()),
    temperature_2m: z.array(z.number()),
  }),
});

type ForecastApiResponse = z.infer<typeof ForecastApiResponseSchema>;

async function fetchJson(url: string): Promise<unknown> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`WEATHER_UPSTREAM_ERROR: ${res.status} ${res.statusText} for ${url}`);
  }
  return await res.json();
}

function getWeatherCondition(code: number): string {
  const conditions: Record<number, string> = {
    0: 'Clear sky',
    1: 'Mainly clear',
    2: 'Partly cloudy',
    3: 'Overcast',
    45: 'Foggy',
    48: 'Depositing rime fog',
    51: 'Light drizzle',
    53: 'Moderate drizzle',
    55: 'Dense drizzle',
    61: 'Slight rain',
    63: 'Moderate rain',
    65: 'Heavy rain',
    71: 'Slight snow fall',
    73: 'Moderate snow fall',
    75: 'Heavy snow fall',
    95: 'Thunderstorm',
  };
  return conditions[code] || 'Unknown';
}

const fetchWeather = createStep({
  id: 'fetch-weather',
  description: 'Fetches weather forecast for a given city',
  inputSchema: z.object({
    city: z.string().min(1).describe('The city to get the weather for'),
  }),
  outputSchema: forecastSchema,
  execute: async ({ inputData }) => {
    if (!inputData) {
      throw new Error('WEATHER_INVALID_INPUT: Input data not found');
    }

    const city = inputData.city.trim();

    const geocodingUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1`;
    const geocodingJson = await fetchJson(geocodingUrl);
    const geocodingData: GeocodingResponse = GeocodingResponseSchema.parse(geocodingJson);

    if (!geocodingData.results?.[0]) {
      throw new Error(`WEATHER_NOT_FOUND: Location '${city}' not found`);
    }

    const { latitude, longitude, name } = geocodingData.results[0];

    // NOTE: Open-Meteo uses weather_code and timezone=auto (no trailing comma).
    const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=precipitation,weather_code&timezone=auto&hourly=precipitation_probability,temperature_2m`;
    const weatherJson = await fetchJson(weatherUrl);
    const data: ForecastApiResponse = ForecastApiResponseSchema.parse(weatherJson);

    if (!data.hourly.temperature_2m.length || !data.hourly.precipitation_probability.length) {
      throw new Error('WEATHER_UPSTREAM_ERROR: Missing hourly forecast arrays');
    }

    const forecast: Forecast = forecastSchema.parse({
      date: data.current.time,
      maxTemp: Math.max(...data.hourly.temperature_2m),
      minTemp: Math.min(...data.hourly.temperature_2m),
      condition: getWeatherCondition(data.current.weather_code),
      precipitationChance: Math.max(...data.hourly.precipitation_probability),
      location: name,
    });

    return forecast;
  },
});

const planActivities = createStep({
  id: 'plan-activities',
  description: 'Suggests activities based on weather conditions',
  inputSchema: forecastSchema,
  outputSchema: z.object({
    activities: z.string(),
  }),
  execute: async ({ inputData }) => {
    if (!inputData) {
      throw new Error('WEATHER_INVALID_INPUT: Forecast data not found');
    }

    // Gate: ensure step contract is satisfied before calling the LLM.
    const forecast = forecastSchema.parse(inputData);

    const prompt = [
      `Based on the following weather forecast for ${forecast.location}, suggest appropriate activities.`,
      '',
      'Forecast JSON (trusted, from Open-Meteo):',
      '```json',
      JSON.stringify(forecast, null, 2),
      '```',
    ].join('\n');

    const response = await agent.stream([
      {
        role: 'user',
        content: prompt,
      },
    ]);

    let activitiesText = '';
    for await (const chunk of response.textStream) {
      activitiesText += chunk;
    }

    return {
      activities: activitiesText.trim(),
    };
  },
});

const weatherWorkflow = createWorkflow({
  id: 'weather-workflow',
  inputSchema: z.object({
    city: z.string().min(1).describe('The city to get the weather for'),
  }),
  outputSchema: z.object({
    activities: z.string(),
  }),
})
  .then(fetchWeather)
  .then(planActivities);

weatherWorkflow.commit();

export { weatherWorkflow };
