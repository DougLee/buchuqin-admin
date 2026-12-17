/**
 * 管理后台领域类型总出口 —— 字段以 buchuqin-api /api/v1 实测响应为准。
 * 金额契约：全部金额字段为整数「分」，展示经 utils/money.fenToYuan、
 * 表单提交经 yuanToFen，禁止在业务代码裸除/乘 100。
 */
export * from "./common";
export * from "./catalog";
export * from "./orders";
export * from "./warehouse";
export * from "./organization";
export * from "./rbac";
export * from "./campus-config";
export * from "./night";
