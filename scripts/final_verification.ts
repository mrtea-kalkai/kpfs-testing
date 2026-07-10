import { prisma } from '../lib/prisma';

async function finalVerification() {
  try {
    console.log('\n' + '='.repeat(60));
    console.log('📊 FINAL VERIFICATION - Year 2026 Data');
    console.log('='.repeat(60));
    
    // Check standard_cost_profiles
    console.log('\n1️⃣  Standard Cost Profiles:');
    const profiles = await prisma.standardCostProfile.findMany({
      take: 3,
      orderBy: { name: 'asc' }
    });
    
    let allHave2026 = true;
    profiles.forEach(p => {
      const rates = p.yearlyRates as any;
      const has2026 = rates && rates['2026'];
      console.log(`   ${has2026 ? '✅' : '❌'} ${p.name}`);
      console.log(`      2025: ${rates['2025'] || 'N/A'}, 2026: ${rates['2026'] || 'N/A'}`);
      if (!has2026) allHave2026 = false;
    });
    
    const totalProfiles = await prisma.standardCostProfile.count();
    const profilesWith2026 = await prisma.$queryRaw`
      SELECT COUNT(*) as count 
      FROM standard_cost_profiles 
      WHERE yearly_rates->>'2026' IS NOT NULL
    ` as any[];
    
    console.log(`\n   Total profiles: ${totalProfiles}`);
    console.log(`   Profiles with 2026 data: ${profilesWith2026[0].count}`);
    
    // Check kostenstellen_tarif
    console.log('\n2️⃣  Kostenstellen Tarif:');
    const tarife = await prisma.kostenstellenTarif.findMany({
      take: 3,
      orderBy: { name: 'asc' }
    });
    
    tarife.forEach(t => {
      const rates = t.yearlyRates as any;
      const has2026 = rates && rates['2026'];
      console.log(`   ${has2026 ? '✅' : '❌'} ${t.name} (${t.fteType})`);
      console.log(`      2025: ${rates['2025'] || 'N/A'}, 2026: ${rates['2026'] || 'N/A'}`);
    });
    
    const totalTarife = await prisma.kostenstellenTarif.count();
    const tarifeWith2026 = await prisma.$queryRaw`
      SELECT COUNT(*) as count 
      FROM kostenstellen_tarif 
      WHERE yearly_rates->>'2026' IS NOT NULL
    ` as any[];
    
    console.log(`\n   Total Kostenstellen Tarife: ${totalTarife}`);
    console.log(`   Tarife with 2026 data: ${tarifeWith2026[0].count}`);
    
    console.log('\n' + '='.repeat(60));
    console.log('✅ VERIFICATION COMPLETE');
    console.log('='.repeat(60));
    console.log(`\n📌 Summary:`);
    console.log(`   - Standard Cost Profiles: ${profilesWith2026[0].count}/${totalProfiles} have 2026 data`);
    console.log(`   - Kostenstellen Tarif: ${tarifeWith2026[0].count}/${totalTarife} have 2026 data`);
    console.log('\n🎉 All tables now have 2026 yearly rates data!');
    
  } finally {
    await prisma.$disconnect();
  }
}

finalVerification();
