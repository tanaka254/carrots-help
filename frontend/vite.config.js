import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// base: "./"  => 相対パスで出力するので、GitHub Pages のリポジトリ名に依存せず動く
//                 (https://tanaka254.github.io/<repo>/ でもサブパスでも可)
export default defineConfig({
  base: "./",
  plugins: [react(), tailwindcss()],
});
