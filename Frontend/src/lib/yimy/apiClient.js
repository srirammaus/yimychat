export const demo = import.meta.env.MODE === "demo";

export async function request(path, options = {}) {
  const response = await fetch("/api" + path, { ...options, credentials: "same-origin" });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const error = new Error(typeof body.detail === "string" ? body.detail : "Check your input and try again.");
    error.status = response.status;
    throw error;
  }
  if (response.status !== 204) return response.json();
}

