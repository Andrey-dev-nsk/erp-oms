<script setup lang="ts">
const toast = useToast()

const { data: users } = await useFetch('/api/users')
const activeUserId = ref<number>(1)

// Вычисляем объект текущего сотрудника
const activeUser = computed(() =>
  (users.value || []).find((u) => u.id === activeUserId.value) || users.value?.[0]
)

// Передаем заголовок x-user-id при каждом запросе товаров
const { data: products, pending, refresh: refreshProducts } = await useFetch('/api/products', {
  headers: computed(() => ({ 'x-user-id': String(activeUserId.value) })),
  watch: [activeUserId]
})

const { data: clients } = await useFetch('/api/clients')
const { data: orders, refresh: refreshOrders } = await useFetch('/api/orders')

const isModalOpen = ref(false)
const isSubmitting = ref(false)
const selectedClientId = ref<number | undefined>(undefined)
const selectedProductId = ref<number | undefined>(undefined)
const quantity = ref(1)

// Колонки таблицы динамически меняются в зависимости от роли
const productColumns = computed(() => {
  const cols = [
    { accessorKey: 'sku', header: 'Артикул' },
    { accessorKey: 'name', header: 'Товар' }
  ]
  if (activeUser.value?.role === 'ADMIN') {
    cols.push({ accessorKey: 'purchasePrice', header: 'Закупка (₽)' })
  }
  if (activeUser.value?.role !== 'WAREHOUSE') {
    cols.push({ accessorKey: 'salePrice', header: 'Продажа (₽)' })
  }
  cols.push(
    { accessorKey: 'stockTotal', header: 'На складе' },
    { accessorKey: 'stockReserved', header: 'В резерве' },
    { accessorKey: 'stockAvailable', header: 'Доступно' }
  )
  return cols
})

const userOptions = computed(() =>
  (users.value || []).map((u) => ({ label: u.name, value: u.id }))
)

const clientOptions = computed(() =>
  (clients.value || []).map((c) => ({
    label: `${c.name} (скидка ${c.discountPercent}%)`,
    value: c.id
  }))
)

const productOptions = computed(() =>
  (products.value || []).map((p) => ({
    label: `${p.name} — доступно ${p.stockAvailable} шт.`,
    value: p.id
  }))
)

const statusLabels: Record<string, { text: string; color: 'warning' | 'info' | 'success' | 'error' | 'neutral' }> = {
  NEW: { text: 'Новый', color: 'neutral' },
  RESERVED: { text: 'В резерве', color: 'warning' },
  PAID: { text: 'Оплачен', color: 'info' },
  SHIPPED: { text: 'Отгружен', color: 'success' },
  CANCELLED: { text: 'Отменен', color: 'error' }
}

async function refreshAll() {
  await Promise.all([refreshProducts(), refreshOrders()])
}

async function createOrder() {
  if (!selectedClientId.value || !selectedProductId.value) return
  isSubmitting.value = true
  try {
    const order = await $fetch<{ orderNumber: string; totalAmount: number }>('/api/orders', {
      method: 'POST',
      headers: { 'x-user-id': String(activeUserId.value) },
      body: {
        clientId: selectedClientId.value,
        items: [{ productId: selectedProductId.value, quantity: Number(quantity.value) }]
      }
    })
    toast.add({
      title: `Заказ ${order.orderNumber} создан`,
      description: `Сумма со скидкой: ${order.totalAmount} ₽. Товар поставлен в резерв.`,
      color: 'success'
    })
    isModalOpen.value = false
    quantity.value = 1
    await refreshAll()
  } catch (err: any) {
    toast.add({
      title: 'Ошибка создания заказа',
      description: err.data?.statusMessage || 'Не удалось создать заказ',
      color: 'error'
    })
  } finally {
    isSubmitting.value = false
  }
}

async function changeStatus(orderId: number, status: string) {
  try {
    await $fetch(`/api/orders/${orderId}/status`, {
      method: 'PATCH' as any,
      headers: { 'x-user-id': String(activeUserId.value) },
      body: { status }
    })
    toast.add({ title: `Статус изменен на ${statusLabels[status]?.text || status}`, color: 'success' })
    await refreshAll()
  } catch (err: any) {
    toast.add({
      title: 'Доступ запрещен / Ошибка',
      description: err.data?.statusMessage || 'Операция запрещена для вашей роли',
      color: 'error'
    })
  }
}
</script>

<template>
  <UApp>
    <UContainer class="py-10 space-y-10">
      <!-- ПЕРЕКЛЮЧАТЕЛЬ СОТРУДНИКА (RBAC) -->
      <div class="flex flex-wrap items-center justify-between gap-4 p-4 rounded-lg bg-gray-900/60 border border-gray-800">
        <div class="flex items-center gap-2 text-sm">
          <span class="text-gray-400">Вы вошли как:</span>
          <UBadge color="primary" variant="solid">{{ activeUser?.role }}</UBadge>
        </div>
        <div class="w-64">
          <USelect v-model="activeUserId" :items="userOptions" class="w-full" />
        </div>
      </div>

      <!-- БЛОК 1: СКЛАД -->
      <div>
        <div class="flex items-center justify-between mb-6">
          <div>
            <h1 class="text-2xl font-bold">Склад и остатки (ERP / OMS)</h1>
            <p class="text-sm text-gray-500">Управление номенклатурой и резервами</p>
          </div>
          <div class="flex items-center gap-3">
            <UBadge color="primary" variant="subtle" size="lg">
              Товаров: {{ products?.length || 0 }}
            </UBadge>
            <UButton
              v-if="activeUser?.role !== 'WAREHOUSE'"
              icon="i-lucide-plus"
              @click="isModalOpen = true"
            >
              Новый заказ
            </UButton>
          </div>
        </div>

        <UCard>
          <UTable :data="products || []" :columns="productColumns" :loading="pending" />
        </UCard>
      </div>

      <!-- БЛОК 2: ЗАКАЗЫ И СТАТУСЫ -->
      <div>
        <h2 class="text-xl font-bold mb-4">Заказы и управление статусами</h2>
        <UCard>
          <div v-if="!orders?.length" class="text-sm text-gray-500 py-4 text-center">
            Заказов пока нет. Нажмите «Новый заказ», чтобы создать первый.
          </div>

          <div v-else class="divide-y divide-gray-800">
            <div v-for="order in orders" :key="order.id" class="py-4 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div class="flex items-center gap-3">
                  <span class="font-bold">{{ order.orderNumber }}</span>
                  <UBadge :color="statusLabels[order.status]?.color || 'neutral'" variant="subtle">
                    {{ statusLabels[order.status]?.text || order.status }}
                  </UBadge>
                  <span class="text-sm text-gray-400">{{ order.client?.name }}</span>
                </div>
                <div class="text-sm text-gray-500 mt-1">
                  Позиций: {{ order.items.map((i) => `${i.product.name} (${i.quantity} шт.)`).join(', ') }}
                  <span v-if="activeUser?.role !== 'WAREHOUSE'" class="text-gray-300 font-medium">
                    — {{ order.totalAmount }} ₽
                  </span>
                </div>

                <div v-if="order?.logs?.length" class="mt-2 pl-3 border-l-2 border-gray-700 space-y-1">
                  <div v-for="log in order.logs" :key="log.id" class="text-xs text-gray-400">
                    <span class="text-gray-500">{{ new Date(log.createdAt).toLocaleTimeString('ru-RU') }}</span>
                    — <span class="text-gray-300">{{ log.user?.name }}</span>: {{ log.comment }}
                  </div>
                </div>
              </div>

              <div class="flex items-center gap-2">
                <UButton
                  v-if="order.status === 'RESERVED' && activeUser?.role !== 'WAREHOUSE'"
                  size="xs"
                  color="info"
                  @click="changeStatus(order.id, 'PAID')"
                >
                  Оплатить
                </UButton>
                <UButton
                  v-if="order.status === 'PAID' && activeUser?.role !== 'MANAGER'"
                  size="xs"
                  color="success"
                  @click="changeStatus(order.id, 'SHIPPED')"
                >
                  Отгрузить со склада
                </UButton>
                <UButton
                  v-if="(order.status === 'RESERVED' || order.status === 'PAID') && activeUser?.role !== 'WAREHOUSE'"
                  size="xs"
                  color="error"
                  variant="soft"
                  @click="changeStatus(order.id, 'CANCELLED')"
                >
                  Отменить заказ
                </UButton>
              </div>
            </div>
          </div>
        </UCard>
      </div>

      <!-- МОДАЛЬНОЕ ОКНО СОЗДАНИЯ ЗАКАЗА -->
      <UModal v-model:open="isModalOpen" title="Оформление нового заказа">
        <template #body>
          <div class="space-y-4">
            <UFormField label="Клиент (контрагент)">
              <USelect v-model="selectedClientId" :items="clientOptions" placeholder="Выберите клиента" class="w-full" />
            </UFormField>

            <UFormField label="Товар">
              <USelect v-model="selectedProductId" :items="productOptions" placeholder="Выберите товар" class="w-full" />
            </UFormField>

            <UFormField label="Количество (шт.)">
              <UInput v-model.number="quantity" type="number" min="1" class="w-full" />
            </UFormField>
          </div>
        </template>

        <template #footer>
          <div class="flex justify-end gap-2 w-full">
            <UButton color="neutral" variant="ghost" @click="isModalOpen = false">Отмена</UButton>
            <UButton :loading="isSubmitting" @click="createOrder">Зарезервировать</UButton>
          </div>
        </template>
      </UModal>
    </UContainer>
  </UApp>
</template>
