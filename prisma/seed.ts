import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

async function main() {
  const admin = await prisma.user.upsert({
    where: { email: 'admin@erp.local' },
    update: {},
    create: {
      email: 'admin@erp.local',
      name: 'Алексей (Админ)',
      passwordHash: 'hashed_secret_123',
      role: 'ADMIN'
    }
  })

    await prisma.user.upsert({
    where: { email: 'manager@erp.local' },
    update: {},
    create: {
      email: 'manager@erp.local',
      name: 'Ирина (Менеджер)',
      passwordHash: 'hashed_secret_123',
      role: 'MANAGER'
    }
  })

  await prisma.user.upsert({
    where: { email: 'warehouse@erp.local' },
    update: {},
    create: {
      email: 'warehouse@erp.local',
      name: 'Дмитрий (Кладовщик)',
      passwordHash: 'hashed_secret_123',
      role: 'WAREHOUSE'
    }
  })

  await prisma.client.createMany({
    data: [
      { name: 'ООО "ТехноОпт"', contactInfo: '+7 999 111-22-33', discountPercent: 10 },
      { name: 'ИП Смирнов А.В.', contactInfo: 'smirnov@shop.ru', discountPercent: 5 }
    ],
    skipDuplicates: true
  })

  await prisma.product.createMany({
    data: [
      { sku: 'PRD-001', name: 'Клавиатура механическая Pro', purchasePrice: 3200, salePrice: 5400, stockTotal: 50, stockReserved: 5 },
      { sku: 'PRD-002', name: 'Монитор 27" IPS 144Hz', purchasePrice: 14500, salePrice: 21900, stockTotal: 15, stockReserved: 2 },
      { sku: 'PRD-003', name: 'Мышь беспроводная Ergo', purchasePrice: 1100, salePrice: 2300, stockTotal: 100, stockReserved: 0 }
    ],
    skipDuplicates: true
  })

  console.log('База успешно заполнена стартовыми данными. Админ ID:', admin.id)
}

main()
  .finally(async () => {
    await prisma.$disconnect()
  })

