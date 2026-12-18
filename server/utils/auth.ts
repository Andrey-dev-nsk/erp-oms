import type { H3Event } from 'h3'

export async function getCurrentUser(event: H3Event) {
    const userIdHeader = getHeader(event, 'x-user-id')
    const userId = Number(userIdHeader)

    if (userId) {
        const user = await prisma.user.findUnique({ where: { id: userId }})
        if (user) return user
    }

    //По умалчанию возвращаем первого пользователя (Админ), если заголовок не передан

    const fallbackUser = await prisma.user.findFirst({ orderBy: { id: 'asc' } })
    if (!fallbackUser) {
        throw createError({ statusCode: 500, statusMessage: 'В системе нет пользавателя'})

    }
    return fallbackUser
}