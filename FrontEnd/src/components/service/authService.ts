import axios from "axios";
import type { AuthResponseModel, UserModel } from "../models/user-model";
import { appConfig } from "../utils/app-config";
import { store } from "../redux/store";
import { login, logout, setUser } from "../redux/auth-slice";
import { clearData } from "../redux/data-slice";



type SessionCheck = { active: boolean, user?: UserModel, expiresAt?: number };

//Separate client: session checks must not trigger the 401 handler again
const sessionClient = axios.create({ withCredentials: true, timeout: 10000, headers: { "X-Requested-With": "XMLHttpRequest" } });


class AuthService {

    private checking: Promise<boolean> | null = null;

    //Login - Step 1 - random code to email
    public async requestCode(email: string): Promise<void> {
        await axios.post(appConfig.authUrl + "request-code", { email });
    }

    //Login - Step 2 - verify code (token for 12 hours)
    public async verifyCode(email: string, code: string): Promise<AuthResponseModel> {
        const response = await axios.post<AuthResponseModel>(appConfig.authUrl + "verify-code", { email, code });
        store.dispatch(login(response.data));
        return response.data;
    }

    //Refresh current user (role may have changed)
    public async refreshMe(): Promise<UserModel> {
        const response = await axios.get<UserModel>(appConfig.authUrl + "me");
        store.dispatch(setUser(response.data));
        return response.data;
    }

    //On page load: a valid cookie restores the session even if the local copy is missing
    public async restoreOnLoad(): Promise<void> {
        if (store.getState().auth.user) return;
        try {
            const { data } = await sessionClient.get<SessionCheck>(appConfig.authUrl + "session", { timeout: 4000 });
            if (data.active && data.user && data.expiresAt) store.dispatch(login({ user: data.user, expiresAt: data.expiresAt }));
        } catch {
            //offline or server restarting - stay on the login screen
        }
    }

    //After a 401: ask the server again before ending the session.
    //Resolves false only when the server confirms that the session has ended.
    public confirmSession(): Promise<boolean> {
        this.checking ??= this.check().finally(() => { this.checking = null; });
        return this.checking;
    }

    private async check(): Promise<boolean> {
        const started = store.getState().auth.expiresAt;
        if (!started) return false;
        try {
            const ask = async () => (await sessionClient.get<SessionCheck>(appConfig.authUrl + "session", { headers: { "X-Session-Expected": "1" } })).data;

            let session = await ask();
            if (session.active === false) {
                await new Promise(resolve => setTimeout(resolve, 1000));
                session = await ask();
            }

            if (store.getState().auth.expiresAt !== started) return !!store.getState().auth.user;
            if (session.active && session.user) {
                store.dispatch(setUser(session.user));
                return true;
            }
            if (session.active !== false) return true;

            store.dispatch(logout());
            store.dispatch(clearData());
            return false;
        } catch {
            return true; //network or server trouble is not a logout
        }
    }

    //Logout - the server revokes the token and deletes the cookie
    public async logout(): Promise<void> {
        await axios.post(appConfig.authUrl + "logout").catch(() => undefined);
        store.dispatch(logout());
        store.dispatch(clearData());
    }

}

export const authService = new AuthService();
