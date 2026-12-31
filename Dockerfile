# حاوية تطوير لمشروع طرنيب — تشغيل + معاينة حية مع Hot Reload
# البناء: docker compose build | التشغيل: docker compose up -d
# Node 22 (LTS): إصدار Expo SDK 54 المدعوم رسميًا — Node 24 سبب انهيارات
# Metro المتكررة (خروج 7) وأخطاء pipeline عند تحديث المعاينة.
FROM node:22-bookworm-slim

WORKDIR /app

# مكتبات النظام اللازمة لتشغيل ONNX Runtime (glibc الأصلي) وتنزيل النموذج وفحص صحة الحاوية
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates wget \
  && rm -rf /var/lib/apt/lists/*

# pnpm بالنسخة المثبتة في packageManager
RUN npm install -g pnpm@9.12.0

# تثبيت الاعتماديات أولاً للاستفادة من كاش الطبقات (تخطّي CUDA لأن الخادم CPU فقط)
ENV ONNXRUNTIME_NODE_INSTALL_CUDA=skip
COPY package.json pnpm-lock.yaml .npmrc ./
RUN pnpm install --prefer-offline

# نسخ باقي المشروع وبناء حزمة الخادم الإنتاجية
COPY . .
RUN pnpm build

EXPOSE 3000 8081

ENV NODE_ENV=production \
    PORT=3000

CMD ["node", "scripts/start-container.mjs"]
