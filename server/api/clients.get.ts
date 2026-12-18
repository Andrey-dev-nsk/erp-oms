export default defineEventHandler(async () => {
  return await prisma.client.findMany({
    orderBy: { name: 'asc' }
  })
})
