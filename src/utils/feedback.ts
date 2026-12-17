import { ElMessage, ElMessageBox, type ElMessageBoxOptions } from "element-plus";

export type NotifyType = "success" | "error" | "warning" | "info";

/**
 * Unified toast feedback helper wrapping Element Plus `ElMessage`.
 * Accepts either a typed level (`"success" | "error" | "warning" | "info"`)
 * or a boolean error flag (`true` -> `"error"`, `false` -> `"success"`).
 */
export function notify(
  message: string,
  typeOrError: NotifyType | boolean = "success",
): void {
  const type: NotifyType =
    typeof typeOrError === "boolean"
      ? typeOrError
        ? "error"
        : "success"
      : typeOrError;
  ElMessage({ message, type, showClose: true });
}

/**
 * Unified confirmation dialog helper wrapping `ElMessageBox.confirm`.
 * Returns `true` if confirmed, `false` if cancelled or closed.
 */
export async function confirmAction(
  message: string,
  title = "确认操作",
  options?: ElMessageBoxOptions,
): Promise<boolean> {
  try {
    await ElMessageBox.confirm(message, title, {
      type: "warning",
      confirmButtonText: "确认",
      cancelButtonText: "取消",
      ...options,
    });
    return true;
  } catch {
    return false;
  }
}
