import { createSlice } from "@reduxjs/toolkit";
import type { PayloadAction } from "@reduxjs/toolkit";
import type { AuthResponseModel, UserModel } from "../models/user-model";


//The token itself is only in an httpOnly cookie (JavaScript cannot read it - safe from XSS).
//Here: who is logged in and until when (12 hours) - not secret.
export interface AuthState {
    expiresAt: number | null;
    user: UserModel | null;
}

//Own keys only - the domain is shared with another app, so the generic keys of older versions are left alone.
//Users coming from an older version get their session back from the cookie.
const EXPIRES_KEY = "pm.expiresAt";
const USER_KEY = "pm.user";


function save(expiresAt: number | null, user: UserModel | null): void {
    try {
        if (expiresAt && user) {
            localStorage.setItem(EXPIRES_KEY, String(expiresAt));
            localStorage.setItem(USER_KEY, JSON.stringify(user));
        } else {
            localStorage.removeItem(EXPIRES_KEY);
            localStorage.removeItem(USER_KEY);
        }
    } catch {
        //storage not available - the cookie still holds the session
    }
}


function loadSession(): AuthState {
    try {
        const expiresAt = Number(localStorage.getItem(EXPIRES_KEY));
        const storedUser = localStorage.getItem(USER_KEY);
        if (expiresAt > Date.now() && storedUser && storedUser !== "undefined") {
            const user = JSON.parse(storedUser) as UserModel;
            if (user?.idUser) {
                save(expiresAt, user);
                return { expiresAt, user };
            }
        }
    } catch {
        //storage not available or unreadable
    }
    save(null, null);
    return { expiresAt: null, user: null };
}

const initialState: AuthState = loadSession();

const authSlice = createSlice({
    name: "auth",
    initialState,

    reducers: {
        login(state, action: PayloadAction<AuthResponseModel>) {
            state.expiresAt = action.payload.expiresAt;
            state.user = action.payload.user;
            save(state.expiresAt, state.user);
        },
        setUser(state, action: PayloadAction<UserModel>) {
            state.user = action.payload;
            save(state.expiresAt, state.user);
        },
        logout(state) {
            state.expiresAt = null;
            state.user = null;
            save(null, null);
        }
    }
});

export const { login, setUser, logout } = authSlice.actions;
export default authSlice.reducer;
