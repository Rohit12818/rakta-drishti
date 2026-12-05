import { auth } from "../firebase";

export async function requestAnalysis(path: string, body: object) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in to use this service.");
  const token = await user.getIdToken();
  return fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
}
