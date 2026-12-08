<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { fmtDateTime } from "../../utils/datetime";
import { fenToYuan } from "../../utils/money";
import AdminPagination from "../../shared/ui/AdminPagination.vue";
import ScaledInput from "./ScaledInput.vue";
import { canParcel, messageOf, parcel } from "./api";
import type { Config, Coupon, Page } from "./api";

const props = defineProps<{ campus: string }>();
const rows = ref<Coupon[]>([]),
  total = ref(0),
  page = ref(1),
  pageSize = ref(20);
const loading = ref(false),
  error = ref(""),
  saving = ref(false),
  formError = ref(""),
  open = ref(false);
const increasingStock = ref(false);
const target = ref<Coupon>(),
  userId = ref("");
const config = ref<Config>();
function blank() {
  return {
    name: "",
    amount: undefined as number | undefined,
    minSpend: 0 as number | undefined,
    stock: 1,
    perUser: 1,
    startsAt: "",
    endsAt: "",
    public: true,
  };
}
const form = reactive(blank());
let seq = 0;
const budget = computed(() => {
  const p = config.value?.platform;
  if (
    !form.amount ||
    !form.stock ||
    p?.campusCouponBps == null ||
    p?.platformCouponBps == null
  )
    return;
  const count =
    increasingStock.value && target.value
      ? Math.max(0, form.stock - target.value.stock)
      : form.stock;
  const campus = Math.round((form.amount * p.campusCouponBps) / 10000) * count;
  return { campus, platform: form.amount * count - campus };
});
async function load() {
  const id = ++seq;
  loading.value = true;
  error.value = "";
  try {
    const result = await parcel<Page<Coupon> | Coupon[]>(
      props.campus,
      "coupons",
      { page: page.value, pageSize: pageSize.value },
    );
    if (id === seq) {
      const all = Array.isArray(result) ? result : result.list;
      total.value = Array.isArray(result) ? result.length : result.total;
      const offset = (page.value - 1) * pageSize.value;
      rows.value =
        all.length === total.value
          ? all.slice(offset, offset + pageSize.value)
          : all;
    }
  } catch (e) {
    if (id === seq) error.value = messageOf(e);
  } finally {
    if (id === seq) loading.value = false;
  }
}
function create() {
  increasingStock.value = false;
  Object.assign(form, blank());
  target.value = undefined;
  formError.value = "";
  open.value = true;
}
function issue(item: Coupon) {
  increasingStock.value = false;
  form.amount = item.amount;
  form.stock = 1;
  target.value = item;
  userId.value = "";
  formError.value = "";
  open.value = true;
}
function increaseStock(item: Coupon) {
  target.value = item;
  form.amount = item.amount;
  form.stock = item.stock + 1;
  increasingStock.value = true;
  formError.value = "";
  open.value = true;
}
async function submit() {
  if (saving.value) return;
  formError.value = "";
  saving.value = true;
  try {
    if (increasingStock.value && target.value) {
      await parcel(
        props.campus,
        "coupons/" + encodeURIComponent(target.value.id) + "/stock",
        {},
        "POST",
        { stock: form.stock },
      );
    } else if (target.value)
      await parcel(
        props.campus,
        "coupons/" + encodeURIComponent(target.value.id) + "/issue",
        {},
        "POST",
        { userId: userId.value.trim() },
      );
    else {
      if (new Date(form.endsAt) <= new Date(form.startsAt))
        throw new Error("结束时间须晚于开始时间");
      await parcel(props.campus, "coupons", {}, "POST", {
        ...form,
        startsAt: new Date(form.startsAt).toISOString(),
        endsAt: new Date(form.endsAt).toISOString(),
      });
    }
    open.value = false;
    ElMessage.success(
      increasingStock.value
        ? "已增加发放总量"
        : target.value
          ? "已定向发放"
          : "已创建优惠券",
    );
    await load();
  } catch (e) {
    formError.value = messageOf(e);
  } finally {
    saving.value = false;
  }
}
async function stop(item: Coupon) {
  if (saving.value) return;
  try {
    await ElMessageBox.confirm(
      "停止后不能再领取这张券，已经领取的券继续有效。",
      "停止发放「" + item.name + "」",
      { confirmButtonText: "停止发放", cancelButtonText: "取消" },
    );
  } catch {
    return;
  }
  saving.value = true;
  try {
    await parcel(
      props.campus,
      "coupons/" + encodeURIComponent(item.id) + "/stop",
      {},
      "POST",
    );
    ElMessage.success("已停止发放");
    await load();
  } catch (e) {
    ElMessage.error(messageOf(e));
  } finally {
    saving.value = false;
  }
}
watch(pageSize, () => (page.value = 1));
watch([page, pageSize], load, { immediate: true });
onMounted(async () => {
  if (canParcel("GET", "config"))
    try {
      config.value = await parcel<Config>(props.campus, "config");
    } catch {
      /* Creating a coupon still validates funding on the server. */
    }
});
</script>
<template>
  <section class="parcel-block">
    <div class="parcel-actions">
      <ElButton
        v-if="canParcel('POST', 'coupons')"
        type="primary"
        @click="create"
        >创建跑腿券</ElButton
      ><ElButton @click="load">刷新</ElButton>
    </div>
    <p v-if="error" class="parcel-error">{{ error }}</p>
    <p v-else-if="loading" class="parcel-empty">正在读取优惠券…</p>
    <p v-else-if="!rows.length" class="parcel-empty">本校区暂无跑腿券。</p>
    <div v-else class="parcel-table-wrap">
      <table class="parcel-table">
        <thead>
          <tr>
            <th>券名 / 范围</th>
            <th>面值 / 门槛</th>
            <th>已领 / 总量</th>
            <th>每人限领</th>
            <th>有效期</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="c in rows" :key="c.id">
            <td>
              {{ c.name }} ·
              {{
                c.active === false
                  ? "已停发"
                  : c.public
                    ? "公开领取"
                    : "定向发放"
              }}
            </td>
            <td>¥{{ fenToYuan(c.amount) }} / ¥{{ fenToYuan(c.minSpend) }}</td>
            <td>{{ c.issued ?? 0 }} / {{ c.stock }}</td>
            <td>{{ c.perUser }}</td>
            <td>
              {{ fmtDateTime(c.startsAt) }} 至 {{ fmtDateTime(c.endsAt) }}
            </td>
            <td>
              <template v-if="c.active !== false"
                ><ElButton
                  v-if="canParcel('POST', 'coupons/:id/issue')"
                  link
                  type="primary"
                  @click="issue(c)"
                  >定向发放</ElButton
                >
                <ElButton
                  v-if="
                    canParcel('POST', 'coupons/:id/stock') &&
                    new Date(c.endsAt).getTime() > Date.now()
                  "
                  link
                  type="primary"
                  @click="increaseStock(c)"
                  >增加总量</ElButton
                >
                <ElButton
                  v-if="canParcel('POST', 'coupons/:id/stop')"
                  link
                  :disabled="saving"
                  @click="stop(c)"
                  >停发</ElButton
                ></template
              >
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <AdminPagination
      v-if="!loading && !error && total"
      v-model:page="page"
      v-model:page-size="pageSize"
      :total="total"
    />
  </section>
  <ElDialog
    v-model="open"
    :title="
      target
        ? (increasingStock ? '增加总量 · ' : '定向发放 · ') + target.name
        : '创建跑腿券'
    "
    width="min(590px, 96vw)"
    :close-on-click-modal="false"
  >
    <form class="parcel-dialog" @submit.prevent="submit">
      <fieldset :disabled="saving">
        <label v-if="increasingStock && target" class="parcel-field">
          调整后的发放总量（原 {{ target.stock }} 张）
          <input
            required
            type="number"
            :min="target.stock + 1"
            :max="2147483647"
            step="1"
            v-model.number="form.stock"
          />
        </label>
        <label v-else-if="target" class="parcel-field"
          >接收用户 ID<input required v-model.trim="userId"
        /></label>
        <div v-else class="parcel-grid">
          <label class="parcel-field"
            >券名<input required maxlength="48" v-model.trim="form.name"
          /></label>
          <label class="parcel-field"
            >面值（元）<ScaledInput required label="面值" v-model="form.amount"
          /></label>
          <label class="parcel-field"
            >服务费门槛（元）<ScaledInput
              required
              label="服务费门槛"
              v-model="form.minSpend"
          /></label>
          <label class="parcel-field"
            >发放总数<input
              required
              type="number"
              min="1"
              v-model.number="form.stock"
          /></label>
          <label class="parcel-field"
            >每人限领<input
              required
              type="number"
              min="1"
              :max="form.stock"
              v-model.number="form.perUser"
          /></label>
          <label class="parcel-field"
            >有效期开始<input
              required
              type="datetime-local"
              v-model="form.startsAt"
          /></label>
          <label class="parcel-field"
            >有效期结束<input
              required
              type="datetime-local"
              v-model="form.endsAt"
          /></label>
          <label class="parcel-field"
            >领取方式<select v-model="form.public">
              <option :value="true">公开领取，也可定向发放</option>
              <option :value="false">仅定向发放</option>
            </select></label
          >
        </div>
        <p v-if="budget" class="parcel-note">
          {{
            increasingStock ? "本次新增券" : target ? "本次定向发放" : "本批券"
          }}按券面全额使用估算，校区承担 ¥{{
            fenToYuan(budget.campus)
          }}，平台承担 ¥{{ fenToYuan(budget.platform) }}。
        </p>
        <p v-if="formError" role="alert" class="parcel-error">
          {{ formError }}
        </p>
        <div class="parcel-actions">
          <ElButton native-type="submit" type="primary" :loading="saving">{{
            increasingStock ? "确认增加" : target ? "确认发放" : "创建优惠券"
          }}</ElButton
          ><ElButton @click="open = false">取消</ElButton>
        </div>
      </fieldset>
    </form>
  </ElDialog>
</template>
