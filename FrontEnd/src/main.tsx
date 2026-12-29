import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { Provider } from "react-redux";
import axios from "axios";

import { CacheProvider } from "@emotion/react";
import createCache from "@emotion/cache";
import { prefixer } from "stylis";
import rtlPlugin from "@mui/stylis-plugin-rtl";
import { CssBaseline, ThemeProvider } from "@mui/material";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import { heIL } from "@mui/x-date-pickers/locales";
import "dayjs/locale/he";

import "react-toastify/dist/ReactToastify.css";
import "./index.css";

import { store } from "./components/redux/store";
import { authService } from "./components/service/authService";
import { theme } from "./components/utils/theme";
import { Layout } from "./components/layout-area/layout/layout";
import { clientId } from "./components/service/liveService";


//Token is sent by the browser in the httpOnly cookie. 401 -> confirm with the server before going back to login
axios.defaults.withCredentials = true;

axios.interceptors.request.use(config => {
    config.headers["X-Requested-With"] = "XMLHttpRequest"; //CSRF - the server rejects changes without it
    config.headers["X-Client-Id"] = clientId; //live updates: this tab skips its own changes
    return config;
});

axios.interceptors.response.use(
    response => response,
    async error => {
        const config = error?.config;
        if (error?.response?.status === 401 && store.getState().auth.user && config && !config.sessionChecked && !String(config.url).includes("auth/verify-code")) {
            if (await authService.confirmSession()) {
                config.sessionChecked = true;
                return axios(config);
            }
        }
        return Promise.reject(error);
    }
);


//RTL for MUI
const rtlCache = createCache({
    key: "muirtl",
    stylisPlugins: [prefixer, rtlPlugin]
});


authService.restoreOnLoad().finally(() => createRoot(document.getElementById("root")!).render(
    <StrictMode>
        <Provider store={store}>
            <CacheProvider value={rtlCache}>
                <ThemeProvider theme={theme}>
                    <LocalizationProvider dateAdapter={AdapterDayjs} adapterLocale="he"
                        localeText={heIL.components.MuiLocalizationProvider.defaultProps.localeText}>
                        <CssBaseline />
                        <BrowserRouter basename={(import.meta.env.BASE_URL || "/").replace(/\/$/, "") || "/"}>
                            <Layout />
                        </BrowserRouter>
                    </LocalizationProvider>
                </ThemeProvider>
            </CacheProvider>
        </Provider>
    </StrictMode>
));
