export {
  ApiRequestError,
  clearToken,
  downloadRoomTemplate,
  fetchAllPages,
  login,
  parcelPhotoBlob,
  request,
  uploadImage,
  type LoginResult,
} from "./client";

import { campusConfigApi } from "./campus-config";
import { catalogApi } from "./catalog";
import { nightApi } from "./night";
import { ordersApi } from "./orders";
import { organizationApi } from "./organization";
import { rbacApi } from "./rbac";
import { warehouseApi } from "./warehouse";

export {
  campusConfigApi,
  catalogApi,
  nightApi,
  ordersApi,
  organizationApi,
  rbacApi,
  warehouseApi,
};

export const api = {
  ...catalogApi,
  ...ordersApi,
  ...warehouseApi,
  ...organizationApi,
  ...rbacApi,
  ...campusConfigApi,
  ...nightApi,
};
