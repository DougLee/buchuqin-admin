<script setup lang="ts">
import { ref, watch } from "vue";
import { ElMessage, type UploadFile } from "element-plus";
import { api, uploadImage } from "../../api";
import type { CampusConfigBundle } from "../../types";
import { notify } from "../../utils/feedback";

const props = defineProps<{
  bundle: CampusConfigBundle;
  canEditProfile: boolean;
}>();

const emit = defineEmits<{
  saved: [];
}>();

const saving = ref(false);
const profileForm = ref({
  name: "",
  shortName: "",
  warehouseName: "",
  address: "",
  servicePhone: "",
  serviceQrcode: "",
  afterSalesGroupQrcode: "",
  // IKRSJ3 #114：群二维码弹窗文案（校区自定义，空=回落默认文案）
  groupQrcodeTip: "",
  // IKS0W7：栏目标签文案（分类页侧栏+首页栏目，空=回落默认文案）
  seckillLabel: "",
  featuredLabel: "",
  homeFeaturedLabel: "",
  clearanceLabel: "",
  // #88/#89：企微在线客服链接（空=小程序用旧客服弹层）
  serviceKfUrl: "",
  // IKRSIY #195：企微企业 ID（openCustomerServiceChat 的 corpAccessId）
  serviceKfCorpId: "",
  // #88/#89：用户可见配送员联系方式（骑手/楼长姓名电话+一键拨打）
  showDeliveryContacts: false,
  status: "active" as "active" | "inactive",
});

watch(
  () => props.bundle,
  (b) => {
    const campus = b.campus as CampusConfigBundle["campus"] & {
      servicePhone?: string;
      serviceQrcode?: string;
      afterSalesGroupQrcode?: string;
      groupQrcodeTip?: string;
      seckillLabel?: string;
      featuredLabel?: string;
      homeFeaturedLabel?: string;
      clearanceLabel?: string;
      serviceKfUrl?: string;
      serviceKfCorpId?: string;
      showDeliveryContacts?: boolean;
    };
    profileForm.value = {
      name: campus.name,
      shortName: campus.shortName,
      warehouseName: campus.warehouseName,
      address: campus.address ?? "",
      servicePhone: campus.servicePhone ?? "",
      serviceQrcode: campus.serviceQrcode ?? "",
      afterSalesGroupQrcode: campus.afterSalesGroupQrcode ?? "",
      groupQrcodeTip: campus.groupQrcodeTip ?? "",
      seckillLabel: campus.seckillLabel ?? "",
      featuredLabel: campus.featuredLabel ?? "",
      homeFeaturedLabel: campus.homeFeaturedLabel ?? "",
      clearanceLabel: campus.clearanceLabel ?? "",
      serviceKfUrl: campus.serviceKfUrl ?? "",
      serviceKfCorpId: campus.serviceKfCorpId ?? "",
      showDeliveryContacts: campus.showDeliveryContacts ?? false,
      status: campus.status === "inactive" ? "inactive" : "active",
    };
  },
  { immediate: true },
);

const qrcodeUploading = ref(false);
/** IKKTWP 客服二维码上传（COS webp） */
async function onQrcodeChange(upload: UploadFile) {
  const file = upload.raw;
  if (!file) return;
  qrcodeUploading.value = true;
  try {
    profileForm.value.serviceQrcode = await uploadImage(file, "app");
    ElMessage.success("二维码已上传");
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : "上传失败");
  } finally {
    qrcodeUploading.value = false;
  }
}

/** IKQXSD post-sale group qrcode upload */
const groupQrcodeUploading = ref(false);
async function onGroupQrcodeChange(upload: UploadFile) {
  const file = upload.raw;
  if (!file) return;
  groupQrcodeUploading.value = true;
  try {
    profileForm.value.afterSalesGroupQrcode = await uploadImage(file, "app");
    ElMessage.success("二维码已上传");
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : "上传失败");
  } finally {
    groupQrcodeUploading.value = false;
  }
}

async function saveProfile() {
  if (!props.canEditProfile || saving.value) return;
  saving.value = true;
  try {
    await api.updateCampus(props.bundle.campus.id, {
      name: profileForm.value.name.trim(),
      shortName: profileForm.value.shortName.trim(),
      warehouseName: profileForm.value.warehouseName.trim(),
      address: profileForm.value.address.trim(),
      // IKHMF1：客服电话（校区自定义，小程序拨号展示）
      servicePhone: profileForm.value.servicePhone.trim(),
      serviceQrcode: profileForm.value.serviceQrcode.trim(),
      afterSalesGroupQrcode: profileForm.value.afterSalesGroupQrcode.trim(),
      // IKRSJ3 #114：群二维码弹窗文案（空=回落默认文案）
      groupQrcodeTip: profileForm.value.groupQrcodeTip.trim(),
      // IKS0W7：栏目标签文案（空=回落默认文案）
      seckillLabel: profileForm.value.seckillLabel.trim(),
      featuredLabel: profileForm.value.featuredLabel.trim(),
      homeFeaturedLabel: profileForm.value.homeFeaturedLabel.trim(),
      clearanceLabel: profileForm.value.clearanceLabel.trim(),
      // #88/#89：企微在线客服链接（空=小程序用旧客服弹层）
      serviceKfUrl: profileForm.value.serviceKfUrl.trim(),
      serviceKfCorpId: profileForm.value.serviceKfCorpId.trim(),
      // #88/#89：用户可见配送员联系方式
      showDeliveryContacts: profileForm.value.showDeliveryContacts,
      // status 不在此提交：防误改校区启停（归校区管理页）
    });
    notify("基础档案已保存");
    emit("saved");
  } catch (error) {
    notify(error instanceof Error ? error.message : "保存失败", true);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <section class="cc-panel">
    <ElForm label-position="top">
      <ElRow :gutter="16">
        <ElCol :xs="24" :sm="12" :lg="8">
          <ElFormItem label="校区全称">
            <ElInput v-model.trim="profileForm.name" :disabled="!canEditProfile" />
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="12" :lg="8">
          <ElFormItem label="简称">
            <ElInput v-model.trim="profileForm.shortName" :disabled="!canEditProfile" />
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="12" :lg="8">
          <ElFormItem label="仓库名">
            <ElInput v-model.trim="profileForm.warehouseName" :disabled="!canEditProfile" />
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="12" :lg="8">
          <ElFormItem label="地址">
            <ElInput v-model.trim="profileForm.address" :disabled="!canEditProfile" />
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="12" :lg="8">
          <ElFormItem label="客服电话（小程序拨号展示）">
            <ElInput
              v-model.trim="profileForm.servicePhone"
              :disabled="!canEditProfile"
              maxlength="20"
              placeholder="如 4008002026"
            />
          </ElFormItem>
        </ElCol>
        <ElCol :span="24">
          <ElFormItem label="客服微信二维码（小程序客服弹层展示）">
            <div class="qrcode-row">
              <img
                v-if="profileForm.serviceQrcode"
                :src="profileForm.serviceQrcode"
                class="qrcode-preview"
                alt="客服二维码"
              />
              <div v-else class="qrcode-empty">未上传</div>
              <div v-if="canEditProfile" class="qrcode-ops">
                <ElUpload
                  :auto-upload="false"
                  :show-file-list="false"
                  accept="image/*"
                  :on-change="onQrcodeChange"
                >
                  <ElButton :loading="qrcodeUploading">上传图片</ElButton>
                </ElUpload>
                <ElButton
                  v-if="profileForm.serviceQrcode"
                  text
                  type="danger"
                  @click="profileForm.serviceQrcode = ''"
                  >移除</ElButton
                >
              </div>
            </div>
          </ElFormItem>
          <ElFormItem label="售后福利群二维码（小程序售后页展示）">
            <div class="qrcode-row">
              <img
                v-if="profileForm.afterSalesGroupQrcode"
                :src="profileForm.afterSalesGroupQrcode"
                class="qrcode-preview"
                alt="售后福利群二维码"
              />
              <div v-else class="qrcode-empty">未上传</div>
              <div v-if="canEditProfile" class="qrcode-ops">
                <ElUpload
                  :auto-upload="false"
                  :show-file-list="false"
                  accept="image/*"
                  :on-change="onGroupQrcodeChange"
                >
                  <ElButton :loading="groupQrcodeUploading">上传图片</ElButton>
                </ElUpload>
                <ElButton
                  v-if="profileForm.afterSalesGroupQrcode"
                  text
                  type="danger"
                  @click="profileForm.afterSalesGroupQrcode = ''"
                  >移除</ElButton
                >
              </div>
            </div>
          </ElFormItem>
          <!-- IKRSJ3 #114：群二维码弹窗文案（校区自定义，空=默认文案） -->
          <ElFormItem label="群二维码弹窗文案（小程序展示，留空用默认文案）">
            <ElInput
              v-model="profileForm.groupQrcodeTip"
              :maxlength="100"
              show-word-limit
              placeholder="如：加入福利群，售后进度与专属优惠第一时间掌握"
            />
          </ElFormItem>
          <!-- IKS0W7：栏目标签文案（校区自定义，空=默认文案；分类页侧栏+首页栏目同名统一） -->
          <ElFormItem label="秒杀栏目名称（留空默认「限时秒杀」）">
            <ElInput
              v-model="profileForm.seckillLabel"
              :maxlength="20"
              :disabled="!canEditProfile"
              placeholder="限时秒杀"
            />
          </ElFormItem>
          <ElFormItem label="分类页推荐名称（留空默认「推荐」）">
            <ElInput
              v-model="profileForm.featuredLabel"
              :maxlength="20"
              :disabled="!canEditProfile"
              placeholder="推荐"
            />
          </ElFormItem>
          <ElFormItem label="首页推荐栏目名称（留空默认「为你推荐」）">
            <ElInput
              v-model="profileForm.homeFeaturedLabel"
              :maxlength="20"
              :disabled="!canEditProfile"
              placeholder="为你推荐"
            />
          </ElFormItem>
          <ElFormItem label="临期栏目名称（留空默认「临期特惠」）">
            <ElInput
              v-model="profileForm.clearanceLabel"
              :maxlength="20"
              :disabled="!canEditProfile"
              placeholder="临期特惠"
            />
          </ElFormItem>
          <!-- #88/#89：企微在线客服链接（空=小程序用旧客服弹层） -->
          <ElFormItem label="企微在线客服链接（留空=小程序用旧客服弹层）">
            <ElInput
              v-model.trim="profileForm.serviceKfUrl"
              :disabled="!canEditProfile"
              placeholder="https://work.weixin.qq.com/kfid/xxx"
            />
          </ElFormItem>
          <!-- IKRSIY #195：企微企业 ID（拉起客服会话必填） -->
          <ElFormItem label="企微企业 ID（拉起在线客服必填）">
            <ElInput
              v-model.trim="profileForm.serviceKfCorpId"
              :disabled="!canEditProfile"
              placeholder="wwxxxxxxxx（企业微信我的企业页复制）"
            />
          </ElFormItem>
          <!-- #88/#89：用户可见配送员联系方式 -->
          <ElFormItem label="用户可见配送员联系方式">
            <ElSwitch
              v-model="profileForm.showDeliveryContacts"
              active-text="开启"
              inactive-text="关闭"
              :disabled="!canEditProfile"
            />
          </ElFormItem>
        </ElCol>
        <!-- 状态下拉已移除（道哥 2026-09-22）：校区启停属组织动作（校区管理页），
           与「配送与营业」的打烊/闭店是两回事，界面上不做在一起防误触 -->
      </ElRow>
    </ElForm>
    <p v-if="!canEditProfile" class="form-hint">当前账号没有基础档案修改权限</p>
    <ElButton
      v-if="canEditProfile"
      type="primary"
      :loading="saving"
      @click="saveProfile"
    >
      保存档案</ElButton
    >
  </section>
</template>

<style scoped>
.cc-panel {
  background: #fff;
  border: 1px solid var(--line);
  border-radius: 18px;
  padding: 22px;
  box-shadow: 0 8px 24px #163f2b08;
  overflow: hidden;
}
.qrcode-row {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-top: 7px;
}
.qrcode-preview {
  width: 88px;
  height: 88px;
  border-radius: 10px;
  border: 1px solid var(--line);
  object-fit: cover;
}
.qrcode-empty {
  width: 88px;
  height: 88px;
  border-radius: 10px;
  border: 1px dashed var(--line);
  display: grid;
  place-items: center;
  font-size: 12px;
  color: var(--muted);
}
.qrcode-ops {
  display: flex;
  align-items: center;
  gap: 8px;
}
@media (max-width: 760px) {
  .cc-panel {
    padding: 14px;
    border-radius: 14px;
  }
  .qrcode-row {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
