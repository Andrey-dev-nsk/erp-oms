export default defineEventHandler(async (event) => {
  const body = await readBody<{
    clientId: number
    items: Array<{ productId: number; quantity: number }>
  }>(event)


  
  // 1. Базовая проверка входных данных (не верим фронтенду)
  if (!body.clientId || !body.items?.length) {
    throw createError({ statusCode: 400, statusMessage: 'Выберите клиента и хотя бы один товар' })
  }

  // 2. Запускаем атомарную транзакцию в PostgreSQL
  return await prisma.$transaction(async (tx) => {
    const client = await tx.client.findUnique({ where: { id: body.clientId } })
    if (!client) {
      throw createError({ statusCode: 404, statusMessage: 'Клиент не найден' })
    }

    let totalAmount = 0
    const orderItemsData = []

    for (const item of body.items) {
      if (item.quantity <= 0) {
        throw createError({ statusCode: 400, statusMessage: 'Количество должно быть больше нуля' })
      }

      const product = await tx.product.findUnique({ where: { id: item.productId } })
      if (!product) {
        throw createError({ statusCode: 404, statusMessage: `Товар ID ${item.productId} не найден` })
      }

      // Проверяем свободный остаток
      const available = product.stockTotal - product.stockReserved
      if (available < item.quantity) {
        throw createError({
          statusCode: 400,
          statusMessage: `Недостаточно товара "${product.name}". Доступно: ${available} шт.`
        })
      }

      // Считаем цену с учетом скидки клиента из базы
      const basePrice = Number(product.salePrice)
      const finalPrice = basePrice * (1 - client.discountPercent / 100)
      totalAmount += finalPrice * item.quantity

      orderItemsData.push({
        productId: product.id,
        quantity: item.quantity,
        priceAtMoment: finalPrice
      })

      // Ставим товар в резерв
      await tx.product.update({
        where: { id: product.id },
        data: { stockReserved: { increment: item.quantity } }
      })
    }

    // Берем первого админа/менеджера из базы (пока не сделали авторизацию)
    const manager = await tx.user.findFirst()
    if (!manager) {
      throw createError({ statusCode: 500, statusMessage: 'В системе нет ни одного менеджера' })
    }
        const currentUser = await getCurrentUser(event)
    if (currentUser.role === 'WAREHOUSE') {
      throw createError({ statusCode: 403, statusMessage: 'Кладовщик не имеет права создавать заказы' })
    }

    // Создаем сам заказ
    const order = await tx.order.create({
      data: {
        orderNumber: `ORD-${Date.now().toString().slice(-6)}`,
        status: 'RESERVED',
        totalAmount,
        clientId: client.id,
        managerId: manager.id,
        items: { create: orderItemsData }
      },
      include: { items: true, client: true }
    })

        // Записываем создание заказа в Audit Log внутри той же транзакции
       await tx.orderLog.create({
      data: {
        orderId: order.id,
        userId: currentUser.id,
        action: 'CREATE',
        fromStatus: null,
        toStatus: 'RESERVED',
        comment: `Создан заказ для ${client.name} на сумму ${totalAmount} ₽`
      }
    })



    return order
  })
})
