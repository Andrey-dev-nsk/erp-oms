export default defineEventHandler(async (event) => {
  const currentUser = await getCurrentUser(event)
  const products = await prisma.product.findMany({
    orderBy: { id: 'asc' }
  })

  return products.map((item) => ({
    id: item.id,
    sku: item.sku,
    name: item.name,
    // Закупочную цену видит ТОЛЬКО Админ!
    purchasePrice: currentUser.role === 'ADMIN' ? item.purchasePrice : null,
    // Цену продажи видят Админ и Менеджер, Кладовщику она не нужна
    salePrice: currentUser.role !== 'WAREHOUSE' ? item.salePrice : null,
    stockTotal: item.stockTotal,
    stockReserved: item.stockReserved,
    stockAvailable: item.stockTotal - item.stockReserved
  }))
})
