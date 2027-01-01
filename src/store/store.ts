import type { SerializedState } from "../types";
import { storageBackend } from "./storageBackend";

const { fetch, persist, reset, compileSharingUrl } = storageBackend;

export const store = {
  get serialized() {
    return fetch();
  },
  set serialized(state: SerializedState) {
    persist(state);
  },
  reset,
  get share() {
    return compileSharingUrl();
  },
};
