// 테스트에서 '@/...' 와 확장자 없는 import 를 그대로 쓰게 해요(node 가 .ts 를 바로 실행).
import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
const src = new URL('../src/', import.meta.url);
registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('@/') || (spec.startsWith('.') && ctx.parentURL?.startsWith(src.href))) {
      const base = fileURLToPath(spec.startsWith('@/') ? new URL(spec.slice(2), src) : new URL(spec, ctx.parentURL));
      const hit = [base, `${base}.ts`, `${base}/index.ts`].find((p) => /\.\w+$/.test(p) && existsSync(p));
      if (hit) return next(pathToFileURL(hit).href, ctx);
    }
    return next(spec, ctx);
  },
});
