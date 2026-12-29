import { defineConfig, loadEnv, type Plugin } from "vite";

//Raise this in a release that needs users to log in again; otherwise they are only asked to refresh
const SESSION_EPOCH = 1;

//Every build gets an id, written into the app and into /version.json, so open tabs notice a new release
function versionFile(info: { build: string, sessionEpoch: number }): Plugin {
    const source = JSON.stringify(info);
    return {
        name: "version-file",
        generateBundle() {
            this.emitFile({ type: "asset", fileName: "version.json", source });
        },
        configureServer(server) {
            server.middlewares.use("/version.json", (_request, response) => {
                response.setHeader("Content-Type", "application/json");
                response.end(source);
            });
        }
    };
}

import react from "@vitejs/plugin-react";

//Ports from .env (VITE_PORT, VITE_PROXY_TARGET) - other projects may use the defaults
export default defineConfig(({ mode }) => {

    const env = loadEnv(mode, ".", "");

    const version = { build: Date.now().toString(36), sessionEpoch: SESSION_EPOCH };

    return {
        base: env.VITE_BASE || "/",
        define: { __APP_VERSION__: JSON.stringify(version) },
        plugins: [react(), versionFile(version)],
        server: {
            host: "0.0.0.0",
            port: Number(env.VITE_PORT || 5173),
            strictPort: true,
            proxy: {
                "/api": {
                    target: env.VITE_PROXY_TARGET || "http://localhost:4000",
                    changeOrigin: true,
                    secure: false
                }
            }
        }
    };
});
