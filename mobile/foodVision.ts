// Estimates foods and nutrients in a meal photo with the OpenAI API.
// The key is read from the environment (mobile/.env.local, EXPO_PUBLIC_OPENAI_API_KEY) and is never logged.
// Note: EXPO_PUBLIC_ values are bundled into the app, which is fine for a local hackathon demo
// but not for a public release. Route the call through a small server before shipping.

export type FoodEstimate = { name: string; serving: string; kcal: number; protein: number; carbs: number; fat: number };

const apiKey = process.env.EXPO_PUBLIC_OPENAI_API_KEY;
const model = process.env.EXPO_PUBLIC_OPENAI_MODEL || "gpt-5.5";

export const hasOpenAIKey = () => !!apiKey;

const schema = {
  name: "meal_estimate",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    required: ["items"],
    properties: {
      items: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["name", "serving", "kcal", "protein", "carbs", "fat"],
          properties: {
            name: { type: "string", description: "Short food name, e.g. 'Scrambled eggs'" },
            serving: { type: "string", description: "Estimated portion, e.g. '2 eggs' or '150 g'" },
            kcal: { type: "number" },
            protein: { type: "number", description: "grams" },
            carbs: { type: "number", description: "grams" },
            fat: { type: "number", description: "grams" },
          },
        },
      },
    },
  },
} as const;

export async function estimateMeal(base64Jpeg: string, mimeType = "image/jpeg"): Promise<FoodEstimate[]> {
  if (!apiKey) throw new Error("Add EXPO_PUBLIC_OPENAI_API_KEY to mobile/.env.local, then restart Expo.");
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model,
      response_format: { type: "json_schema", json_schema: schema },
      messages: [
        { role: "system", content: "You are a nutrition assistant. Identify each distinct food or drink in the photo, estimate its portion size, and estimate calories and macronutrients for that portion. Be realistic and concise. If the photo has no food, return an empty items list." },
        { role: "user", content: [
          { type: "text", text: "Estimate what is in this meal." },
          { type: "image_url", image_url: { url: `data:${mimeType};base64,${base64Jpeg}` } },
        ] },
      ],
    }),
  });
  if (!response.ok) {
    const detail = await response.json().catch(() => null);
    throw new Error(detail?.error?.message ?? `OpenAI request failed (${response.status}).`);
  }
  const json = await response.json();
  const content = json.choices?.[0]?.message?.content;
  if (!content) throw new Error("The photo couldn’t be read. Try another one.");
  const items = (JSON.parse(content).items ?? []) as FoodEstimate[];
  return items.map((item) => ({ ...item, kcal: Math.round(item.kcal), protein: Math.round(item.protein), carbs: Math.round(item.carbs), fat: Math.round(item.fat) }));
}
