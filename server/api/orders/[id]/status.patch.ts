import type { OrderStatus } from '@prisma/client'

// Матрица разрешенных переходов (State Machine)
const ALLOWED_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  NEW: ['RESERVED', 'CANCELLED'],
  RESERVED: ['PAID', 'CANCELLED'],
  PAID: ['SHIPPED', 'CANCELLED'],
  SHIPPED: [],    // Финальный статус, менять нельзя
  CANCELLED: []   // Финальный статус, менять нельзя
}

export default defineEventHandler(async (event) => {
  const id = Number(getRouterParam(event, 'id'))
  const body = await readBody<{ status: OrderStatus }>(event)

  if (!id || !body.status) {
    throw createError({ statusCode: 400, statusMessage: 'Некорректный ID заказа или статус' })
  }

  return await prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({
      where: { id },
      include: { items: true }
    })

    if (!order) {
      throw createError({ statusCode: 404, statusMessage: 'Заказ не найден' })
    }

    // 1. Проверяем, разрешен ли такой переход по правилам State Machine
    const allowedNext = ALLOWED_TRANSITIONS[order.status] || []
    if (!allowedNext.includes(body.status)) {
      throw createError({
        statusCode: 400,
        statusMessage: `Недопустимый переход статуса: из ${order.status} в ${body.status}`
      })
    }

    // 2. Пересчитываем склад в зависимости от нового статуса
    if (body.status === 'SHIPPED') {
      // Отгрузка: списываем И со склада, И из резерва
      for (const item of order.items) {
        await tx.product.update({
          where: { id: item.productId },
          data: {
            stockTotal: { decrement: item.quantity },
            stockReserved: { decrement: item.quantity }
          }
        })
      }
    } else if (body.status === 'CANCELLED') {
      // Отмена: возвращаем товар из резерва в свободную продажу
      for (const item of order.items) {
        await tx.product.update({
          where: { id: item.productId },
          data: {
            stockReserved: { decrement: item.quantity }
          }
        })
      }
    }

       const currentUser = await tx.user.findFirst()
    if (!currentUser) {
      throw createError({ statusCode: 500, statusMessage: 'Пользователь не найден' })
    }

    // 3. Обновляем статус самого заказа
    const updatedOrder = await tx.order.update({
      where: { id },
      data: { status: body.status }
    })

    // 4. Фиксируем изменение в журнале Audit Log
    await tx.orderLog.create({
      data: {
        orderId: order.id,
        userId: currentUser.id,
        action: 'STATUS_CHANGE',
        fromStatus: order.status,
        toStatus: body.status,
        comment: `Статус изменен: ${order.status} → ${body.status}`
      }
    })

    return updatedOrder

  })
})
