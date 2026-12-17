import { onBeforeUnmount, onMounted, ref, watch, type Ref, type WatchSource } from "vue";
import { notify } from "../utils/feedback";

export interface PagedListQuery {
  page: number;
  pageSize: number;
  keyword?: string;
}

export interface PagedListResult<T> {
  items: T[];
  total: number;
}

export interface UsePagedListOptions<T> {
  /** Return `null` when prerequisites (e.g. campusId) are missing to clear list without fetching. */
  fetcher: (query: PagedListQuery) => Promise<PagedListResult<T> | null>;
  initialPageSize?: number;
  /** Debounce delay in ms for `keyword` changes. Set `0` to disable automatic keyword watching. */
  keywordDebounceMs?: number;
  /** Reactive sources (filters, campusId, tabs) that trigger a reload when changed. */
  watchSources?: WatchSource[];
  /** Reset page to 1 when a watched source changes (default `true`). */
  resetPageOnWatch?: boolean;
  /** Automatically call `load()` on `onMounted` (default `true`). */
  loadOnMount?: boolean;
  /** Fallback error message when `fetcher` throws a non-Error value. */
  errorMessage?: string;
  /** Custom error handler; defaults to `notify(message, "error")`. Pass `null` to silence toast. */
  onError?: ((error: unknown, message: string) => void) | null;
  /** Clear `rows` and `total` when an error occurs (default `false`). */
  clearOnError?: boolean;
}

/**
 * Reusable server-paginated list state with stale-request generation guard
 * and optional debounced keyword search.
 */
export function usePagedList<T>(options: UsePagedListOptions<T>) {
  const {
    fetcher,
    initialPageSize = 20,
    keywordDebounceMs = 280,
    watchSources,
    resetPageOnWatch = true,
    loadOnMount = true,
    errorMessage = "加载失败",
    onError,
    clearOnError = false,
  } = options;

  const rows = ref<T[]>([]) as Ref<T[]>;
  const page = ref(1);
  const pageSize = ref(initialPageSize);
  const total = ref(0);
  const loading = ref(false);
  const error = ref("");
  const keyword = ref("");

  let generation = 0;
  let debounceTimer: ReturnType<typeof setTimeout> | undefined;
  let skipPageWatch = false;

  function cancelDebounce() {
    if (debounceTimer !== undefined) {
      clearTimeout(debounceTimer);
      debounceTimer = undefined;
    }
  }

  function clear() {
    generation += 1;
    rows.value = [];
    total.value = 0;
    error.value = "";
    loading.value = false;
  }

  async function load(): Promise<void> {
    const request = ++generation;
    loading.value = true;
    error.value = "";
    try {
      const result = await fetcher({
        page: page.value,
        pageSize: pageSize.value,
        keyword: keyword.value.trim() || undefined,
      });
      if (request !== generation) return;
      if (result === null) {
        rows.value = [];
        total.value = 0;
      } else {
        rows.value = result.items ?? [];
        total.value = result.total ?? 0;
      }
    } catch (err) {
      if (request !== generation) return;
      const msg = err instanceof Error ? err.message : errorMessage;
      error.value = msg;
      if (clearOnError) {
        rows.value = [];
        total.value = 0;
      }
      if (onError !== null) {
        if (onError) onError(err, msg);
        else notify(msg, "error");
      }
    } finally {
      if (request === generation) loading.value = false;
    }
  }

  function search(): Promise<void> {
    cancelDebounce();
    if (page.value !== 1) {
      skipPageWatch = true;
      page.value = 1;
    }
    return load();
  }

  watch([page, pageSize], () => {
    if (skipPageWatch) {
      skipPageWatch = false;
      return;
    }
    void load();
  });

  if (watchSources?.length) {
    watch(watchSources, () => {
      if (resetPageOnWatch && page.value !== 1) {
        skipPageWatch = true;
        page.value = 1;
      }
      void load();
    });
  }

  if (keywordDebounceMs > 0) {
    watch(keyword, () => {
      cancelDebounce();
      debounceTimer = setTimeout(() => {
        debounceTimer = undefined;
        void search();
      }, keywordDebounceMs);
    });
  }

  if (loadOnMount) {
    onMounted(() => {
      void load();
    });
  }

  onBeforeUnmount(() => {
    cancelDebounce();
    generation += 1;
  });

  return {
    rows,
    page,
    pageSize,
    total,
    loading,
    error,
    keyword,
    load,
    search,
    clear,
  };
}
