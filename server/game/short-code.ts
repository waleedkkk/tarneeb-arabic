import { randomInt } from "node:crypto";

/**
 * رمز قصير من أرقام عشرية فقط — نفس منطق رموز غرف TCP حرفيًا، لكن بمولد
 * آمن تشفيريًا. يُستخدم لأدلة الدعوة القصيرة (WSS-LAN وRTC).
 */
export function generateShortCode(length = 6): string {
  let code = "";
  for (let i = 0; i < length; i++) {
    code += String(randomInt(10));
  }
  return code;
}
