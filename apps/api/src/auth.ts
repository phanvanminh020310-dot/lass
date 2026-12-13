import { SignJWT, jwtVerify } from "jose";
import { z } from "zod";
import { AppError } from "./errors.js";

export interface AuthContext {
  readonly userId: string;
  readonly tenantId: string;
  readonly role: string;
  readonly email: string;
}

const tokenPayloadSchema = z.object({
  sub: z.string().uuid(),
  tenant_id: z.string().uuid(),
  role: z.string().min(1),
  email: z.string().email(),
});

function encodeSecret(secret: string): Uint8Array {
  return new TextEncoder().encode(secret);
}

export async function signAuthToken(
  context: AuthContext,
  jwtSecret: string,
  expiresIn: string = "8h",
): Promise<string> {
  return new SignJWT({
    tenant_id: context.tenantId,
    role: context.role,
    email: context.email,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(context.userId)
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(encodeSecret(jwtSecret));
}

export async function verifyAuthToken(token: string, jwtSecret: string): Promise<AuthContext> {
  try {
    const { payload } = await jwtVerify(token, encodeSecret(jwtSecret), {
      algorithms: ["HS256"],
    });
    const parsed = tokenPayloadSchema.safeParse(payload);
    if (!parsed.success) {
      throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");
    }
    return {
      userId: parsed.data.sub,
      tenantId: parsed.data.tenant_id,
      role: parsed.data.role,
      email: parsed.data.email,
    };
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    throw new AppError("UNAUTHORIZED", "Token xác thực không hợp lệ hoặc đã hết hạn.");
  }
}

export function extractBearerToken(authorizationHeader: string | undefined): string {
  if (!authorizationHeader) {
    throw new AppError("UNAUTHORIZED", "Thiếu thông tin xác thực (Authorization header).");
  }
  const [scheme, token] = authorizationHeader.split(" ");
  if (scheme?.toLowerCase() !== "bearer" || !token) {
    throw new AppError("UNAUTHORIZED", "Định dạng Authorization Bearer không hợp lệ.");
  }
  return token;
}
