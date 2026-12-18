export default defineEventHandler(async () => {
  return await prisma.order.findMany({
    orderBy: { createdAt: 'desc' },
    include: {
      client: true,
      items: {
        include: { product: true }
      },
      logs: {
        orderBy: { createdAt: 'desc'},
        include: { user: true }
      }
    }
  })
})
