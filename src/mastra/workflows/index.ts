import { openai } from '@ai-sdk/openai';
import { Agent } from '@mastra/core/agent';
import { createStep, createWorkflow } from '@mastra/core/workflows';
import { z } from 'zod';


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
    precipitation: z.number(),
    weathercode: z.number(),
  }),
  hourly: z.object({
    precipitation_probability: z.array(z.number()),
    temperature_2m: z.array(z.number()),
  }),
});

type WeatherResponse = z.infer<typeof weatherResponseSchema>;

function assertOk(response: Response, url: string): void {
  if (!response.ok) {
    throw new Error(`Request failed (${response.status}) for ${url}`);
  }
}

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

        Example (single day):

        📅 Tuesday, March 12, 2026
        ═══════════════════════════

        🌡️ WEATHER SUMMARY
        • Conditions: Light rain
        • Temperature: 8°C/46°F to 12°C/54°F
        • Precipitation: 70% chance

        🌅 MORNING ACTIVITIES
        Outdoor:
        • Riverside Walk (Central River Path) - Short loop with covered viewpoints
          Best timing: 09:30–10:30
          Note: Wear waterproof shoes; avoid slippery boardwalk sections

        🌞 AFTERNOON ACTIVITIES
        Outdoor:
        • Market Visit (Old Town Square) - Browse stalls between showers
          Best timing: 13:00–14:30
          Note: Bring a compact umbrella; prioritize arcades/covered lanes


        🏠 INDOOR ALTERNATIVES
        • City History Museum - Exhibits and a café nearby
          Ideal for: steady rain or thunderstorms

        ⚠️ SPECIAL CONSIDERATIONS
        • Gusty wind possible—secure hats/hoods and avoid exposed ridgelines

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

function validateActivityPlanFormat(text: string): { ok: true } | { ok: false; reason: string } {
  const requiredMarkers = [
    '🌡️ WEATHER SUMMARY',
    '🌅 MORNING ACTIVITIES',
    '🌞 AFTERNOON ACTIVITIES',
    '🏠 INDOOR ALTERNATIVES',
    '⚠️ SPECIAL CONSIDERATIONS',
  ];

  const missing = requiredMarkers.filter((m) => !text.includes(m));
  if (missing.length > 0) {
    return { ok: false, reason: `Missing section(s): ${missing.join(', ')}` };
  }

  // Basic date header check (starts with the calendar emoji somewhere near the top)
  if (!text.trimStart().startsWith('📅')) {
    return { ok: false, reason: 'Missing date header line starting with 📅' };
  }

  return { ok: true };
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
      throw new Error('Input data not found');
    }

    const geocodingUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(inputData.city)}&count=1`;
    const geocodingResponse = await fetch(geocodingUrl);
    assertOk(geocodingResponse, geocodingUrl);

    const geocodingJson = (await geocodingResponse.json()) as unknown;
    const geocodingParsed: GeocodingResponse = geocodingResponseSchema.parse(geocodingJson);

    if (!geocodingParsed.results?.[0]) {
      throw new Error(`Location '${inputData.city}' not found`);
    }

    const { latitude, longitude, name } = geocodingParsed.results[0];

    const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=precipitation,weathercode&timezone=auto,&hourly=precipitation_probability,temperature_2m`;
    const weatherResponse = await fetch(weatherUrl);
    assertOk(weatherResponse, weatherUrl);

    const weatherJson = (await weatherResponse.json()) as unknown;
    const data: WeatherResponse = weatherResponseSchema.parse(weatherJson);

    const forecast = {
      date: new Date().toISOString(),
      maxTemp: Math.max(...data.hourly.temperature_2m),
      minTemp: Math.min(...data.hourly.temperature_2m),
      condition: getWeatherCondition(data.current.weathercode),
      precipitationChance: data.hourly.precipitation_probability.reduce((acc, curr) => Math.max(acc, curr), 0),
      location: inputData.city,
    };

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

    const prompt = `Based on the following weather forecast for ${forecast.location}, suggest appropriate activities:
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

    const formatCheck = validateActivityPlanFormat(activitiesText);
    if (formatCheck.ok) {
      return { activities: activitiesText };
    }

    // Single retry with explicit correction instruction.
    const retryPrompt = `Your previous answer did not follow the required format (${formatCheck.reason}).\n\nRewrite the activity plan using the exact required headers/emoji/template and output ONLY the formatted plan.\n\nForecast:\n${JSON.stringify(
      forecast,
      null,
      2,
    )}`;

    const retryResponse = await agent.stream([
      { role: 'user', content: retryPrompt },
    ]);

    let retriedText = '';
    for await (const chunk of retryResponse.textStream) {
      process.stdout.write(chunk);
      retriedText += chunk;
    }

    const retryCheck = validateActivityPlanFormat(retriedText);
    if (!retryCheck.ok) {
      throw new Error(`LLM output failed format validation after retry: ${retryCheck.reason}`);
    }

    return { activities: retriedText };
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
