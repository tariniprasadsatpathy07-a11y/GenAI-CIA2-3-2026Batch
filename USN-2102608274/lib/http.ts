import { timingSafeEqual } from "node:crypto";
import { AppError, validateInput } from "@/lib/contracts";
import { generateWithGemini } from "@/lib/gemini";

function matchesSecret(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export async function generateResponse(request: Request, requireAppKey: boolean) {
  const requestId = crypto.randomUUID();
  try {
    if (requireAppKey) {
      const expected = process.env.APP_API_KEY;
      if (!expected) throw new AppError(503, "APP_API_NOT_CONFIGURED", "External API authentication is not configured on this deployment.");
      const authorization = request.headers.get("authorization") ?? "";
      const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1] ?? "";
      if (!token || !matchesSecret(token, expected)) throw new AppError(401, "UNAUTHORIZED", "A valid Bearer app API key is required.");
    }
    const contentLength = Number(request.headers.get("content-length") ?? 0);
    if (contentLength > 20_000) throw new AppError(413, "REQUEST_TOO_LARGE", "Request body must be 20 KB or smaller.");
    let body: unknown;
    try {
      const raw = await request.text();
      if (raw.length > 20_000) throw new AppError(413, "REQUEST_TOO_LARGE", "Request body must be 20 KB or smaller.");
      body = JSON.parse(raw);
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError(400, "INVALID_JSON", "Request body must contain valid JSON.");
    }
    const input = validateInput(body);
    const result = await generateWithGemini(input);
    return Response.json({ ok: true, data: result }, { status: 200, headers: { "cache-control": "no-store" } });
  } catch (error) {
    const appError = error instanceof AppError ? error : new AppError(500, "INTERNAL_ERROR", "Something went wrong. Please try again.");
    return Response.json({ ok: false, error: { code: appError.code, message: appError.message, requestId } }, { status: appError.status, headers: { "cache-control": "no-store" } });
  }
}
