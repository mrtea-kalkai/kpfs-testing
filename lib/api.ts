import { z } from "zod";

/**
 * Type-safe API fetch wrapper with Zod validation
 * Throws on HTTP errors or validation failures
 */
export async function fetchAPI<T>(
  url: string,
  schema: z.ZodSchema<T>,
  options?: RequestInit
): Promise<T> {
  const response = await fetch(url, options);

  // Check HTTP status
  if (!response.ok) {
    const errorText = await response.text();
    let errorMessage: string;

    try {
      const errorJson = JSON.parse(errorText);
      errorMessage = errorJson.error || errorJson.message || `HTTP ${response.status}`;
    } catch {
      errorMessage = `HTTP ${response.status}: ${errorText}`;
    }

    throw new Error(errorMessage);
  }

  // Parse JSON
  const data = await response.json();

  // Validate with Zod schema
  try {
    return schema.parse(data);
  } catch (error) {
    if (error instanceof z.ZodError) {
      console.error("API response validation failed:", error.issues);
      throw new Error(
        `API response validation failed: ${error.issues.map((e: z.ZodIssue) => `${e.path.join(".")}: ${e.message}`).join(", ")}`
      );
    }
    throw error;
  }
}

/**
 * Type-safe POST/PUT/PATCH wrapper with Zod validation
 */
export async function mutateAPI<TRequest, TResponse>(
  url: string,
  method: "POST" | "PUT" | "PATCH" | "DELETE",
  responseSchema: z.ZodSchema<TResponse>,
  body?: TRequest
): Promise<TResponse> {
  return fetchAPI(url, responseSchema, {
    method,
    headers: {
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}
