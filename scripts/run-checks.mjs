import { createServer } from "vite";

// 检查只覆盖纯逻辑模块；.vue 组件在 SSR 运行器里无法编译，用空组件顶替。
const stubVue = {
  name: "stub-vue-components",
  enforce: "pre",
  resolveId(id) {
    if (id.endsWith(".vue")) return "\0vue-component-stub";
    return null;
  },
  load(id) {
    if (id === "\0vue-component-stub") return "export default {}";
    return null;
  }
};

const server = await createServer({ logLevel: "error", plugins: [stubVue] });
let failures = 1;
try {
  ({ failures } = await server.ssrLoadModule("/scripts/checks.ts"));
} finally {
  await server.close();
}
if (failures > 0) {
  console.error(`\n${failures} 项检查未通过`);
  process.exit(1);
}
console.log("\n全部检查通过");
