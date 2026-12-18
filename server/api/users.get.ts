export default defineEventHandler(async () => {
  return await prisma.user.findMany({
    orderBy: { id: 'asc' },
    select: { id: true, name: true, role: true } // Не отдаем passwordHash на фронтенд!
  })
})
