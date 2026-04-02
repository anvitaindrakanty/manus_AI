import { configureStore } from "@reduxjs/toolkit";
import threadSlice from "./threadSlice";
import chatSlice from "./chatSlice";
export const store = configureStore({
  reducer: {
    thread: threadSlice,
    chat:chatSlice
  },
});

// Infer the `RootState` and `AppDispatch` types from the store itself
export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;