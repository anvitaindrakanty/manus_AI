type HttpVerb = "GET" | "PUT" | "POST" | "PATCH" | "DELETE";

export async function makeHttpReq<T>(
  verb: HttpVerb,
  endpoint: string,
  input?: T
) {
  const res = await fetch(`/api/${endpoint}`, {
    method: verb,
    headers: {
      accept: "application/json",
      "Content-Type": "application/json",
    },
    body: verb === "GET" ? undefined : JSON.stringify(input),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`${res.status} ${res.statusText} - ${text}`);
  }

  return await res.json();
}
