import { openai } from '@ai-sdk/openai';
import { Agent } from '@mastra/core/agent';
import { createStep, createWorkflow } from '@mastra/core/workflows';
import { z } from 'zod';

const llm = openai('gpt-4o');

const agent = new Agent({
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

type StepId = 'fetch-weather' | 'plan-activities';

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

const geocodingResponseSchema = z.object({
  results: z
    .array(
      z.object({
        latitude: z.number(),
        longitude: z.number(),
        name: z.string(),
      }),
    )
    .optional(),
});

type GeocodingResponse = z.infer<typeof geocodingResponseSchema>;

const weatherResponseSchema = z.object({
  current: z.object({
    time: z.string(),
    precipitation: z.number().optional(),
    weathercode: z.number(),
  }),
  hourly: z.object({
    precipitation_probability: z.array(z.number()),
    temperature_2m: z.array(z.number()),
  }),
});

type WeatherResponse = z.infer<typeof weatherResponseSchema>;

async function fetchJson<T>({
  url,
  step,
  schema,
}: {
  url: string;
  step: StepId;
  schema: z.ZodType<T>;
}): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`[${step}] HTTP ${res.status} when calling ${url}`);
  }

  const json = await res.json();
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new Error(
      `[${step}] Unexpected response shape from ${url}: ${parsed.error.message}`,
    );
  }

  return parsed.data;
}

const fetchWeather = createStep({
  id: 'fetch-weather',
  description: 'Fetches weather forecast for a given city',
  inputSchema: z.object({
    city: z.string().describe('The city to get the weather for'),
  }),
  outputSchema: forecastSchema,
  execute: async ({ inputData }) => {
    if (!inputData) {
      throw new Error("[fetch-weather] Input data not found");
    }

    const geocodingUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(inputData.city)}&count=1`;
    const geocodingData = await fetchJson<GeocodingResponse>({
      url: geocodingUrl,
      step: 'fetch-weather',
      schema: geocodingResponseSchema,
    });

    if (!geocodingData.results?.[0]) {
      throw new Error(`[fetch-weather] Location '${inputData.city}' not found`);
    }

    const { latitude, longitude } = geocodingData.results[0];

    // NOTE: keep the response small and deterministic by requesting only what we need.
    const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=precipitation,weathercode&timezone=auto&hourly=precipitation_probability,temperature_2m`;
    const data = await fetchJson<WeatherResponse>({
      url: weatherUrl,
      step: 'fetch-weather',
      schema: weatherResponseSchema,
    });

    if (data.hourly.temperature_2m.length === 0) {
      throw new Error('[fetch-weather] Missing hourly.temperature_2m values');
    }
    if (data.hourly.precipitation_probability.length === 0) {
      throw new Error('[fetch-weather] Missing hourly.precipitation_probability values');
    }

    const forecast = forecastSchema.parse({
      date: new Date().toISOString(),
      maxTemp: Math.max(...data.hourly.temperature_2m),
      minTemp: Math.min(...data.hourly.temperature_2m),
      condition: getWeatherCondition(data.current.weathercode),
      precipitationChance: Math.max(...data.hourly.precipitation_probability),
      location: inputData.city,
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
    const forecast = inputData;

    if (!forecast) {
      throw new Error('Forecast data not found');
    }

    const prompt = `Based on the following weather forecast for ${forecast.location}, suggest appropriate activities.

WEATHER_FORECAST_JSON:
${JSON.stringify(forecast, null, 2)}
`;

    const response = await agent.stream([
      {
        role: 'user',
        content: prompt,
      },
    ]);

    let activitiesText = '';

    for await (const chunk of response.textStream) {
      process.stdout.write(chunk);
      activitiesText += chunk;
    }

    const trimmed = activitiesText.trim();
    if (!trimmed) {
      throw new Error('[plan-activities] Model returned empty activity plan');
    }
    if (!trimmed.includes('WEATHER SUMMARY')) {
      throw new Error(
        "[plan-activities] Activity plan did not include required 'WEATHER SUMMARY' section",
      );
    }

    return {
      activities: trimmed,
    };
  },
});

const weatherWorkflow = createWorkflow({
  id: 'weather-workflow',
  inputSchema: z.object({
    city: z.string().describe('The city to get the weather for'),
  }),
  outputSchema: z.object({
    activities: z.string(),
  }),
})
  .then(fetchWeather)
  .then(planActivities);

weatherWorkflow.commit();

export { weatherWorkflow };
