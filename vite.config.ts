import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import Components from "unplugin-vue-components/vite";
import { ElementPlusResolver } from "unplugin-vue-components/resolvers";
const apiTarget = process.env.VITE_API_PROXY_TARGET || 'http://localhost:3100';
if (!['localhost', '127.0.0.1', 'admin-test.buchuqin.com'].includes(new URL(apiTarget).hostname)) throw new Error('本地开发只允许本机或测试API，禁止生产连接');

function getNodeModulePkg(id: string): string | null {
  const normalized = id.replace(/\\/g, "/");
  const idx = normalized.lastIndexOf("/node_modules/");
  if (idx === -1) return null;
  const rest = normalized.slice(idx + "/node_modules/".length);
  if (rest.startsWith("@")) {
    const parts = rest.split("/");
    return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : null;
  }
  return rest.split("/")[0] || null;
}

// 本地 API 约定跑 PORT=3100（3000 被其他项目占用），见 .env / 运维记忆
export default defineConfig({
  plugins: [
    vue(),
    Components({
      resolvers: [ElementPlusResolver({ importStyle: "css" })],
      dts: "src/components.d.ts",
    }),
    { name: 'local-night-preview-isolation', apply: 'serve', configureServer(server) {
      if (['http://localhost:3150', 'http://127.0.0.1:3150', 'https://admin-test.buchuqin.com'].includes(apiTarget)) server.middlewares.use((_req, res, next) => {
        res.setHeader('Content-Security-Policy', `default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; connect-src 'self' blob: ws://localhost:* ws://127.0.0.1:* ${new URL(apiTarget).origin}; img-src 'self' data: blob: ${new URL(apiTarget).origin}; frame-src 'none'`);
        next();
      });
    } },
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          const pkg = getNodeModulePkg(id);
          if (!pkg) return;
          if (pkg === "xlsx") return "vendor-xlsx";
          if (pkg === "element-plus" || pkg.startsWith("@element-plus/")) return "vendor-element-plus";
          if (pkg === "vue" || pkg === "vue-router" || pkg.startsWith("@vue/")) return "vendor-vue";
        },
      },
    },
  },
  server: {
    port: 5190,
    strictPort: true,
    proxy: { "/api": { target: apiTarget, changeOrigin: true } },
  },
});
