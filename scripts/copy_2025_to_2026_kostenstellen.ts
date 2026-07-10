import { prisma } from '../lib/prisma';

async function copyYearlyRatesKostenstellen() {
  try {
    console.log('📊 Fetching kostenstellen_tarif...');
    
    const tarife = await prisma.kostenstellenTarif.findMany();
    
    console.log(`Found ${tarife.length} Kostenstellen Tarife\n`);
    
    let updatedCount = 0;
    let skippedCount = 0;
    
    for (const tarif of tarife) {
      const yearlyRates = tarif.yearlyRates as any;
      
      // Check if yearlyRates exists and has 2025 data
      if (yearlyRates && typeof yearlyRates === 'object' && yearlyRates['2025']) {
        const rate2025 = yearlyRates['2025'];
        
        // Check if 2026 already exists
        if (yearlyRates['2026']) {
          console.log(`  ⏭️  Skipped: ${tarif.name} (2026 already exists)`);
          skippedCount++;
        } else {
          // Copy 2025 to 2026
          const updatedRates = {
            ...yearlyRates,
            '2026': rate2025
          };
          
          await prisma.kostenstellenTarif.update({
            where: { id: tarif.id },
            data: { yearlyRates: updatedRates }
          });
          
          console.log(`  ✅ Updated: ${tarif.name} - 2025: ${rate2025} → 2026: ${rate2025}`);
          updatedCount++;
        }
      } else {
        console.log(`  ⚠️  No 2025 data: ${tarif.name}`);
        skippedCount++;
      }
    }
    
    console.log('\n' + '='.repeat(50));
    console.log(`✅ Updated: ${updatedCount} Kostenstellen Tarife`);
    console.log(`⏭️  Skipped: ${skippedCount} Kostenstellen Tarife`);
    console.log('='.repeat(50));
    
    // Verify a few samples
    console.log('\n📋 Sample verification (first 5):');
    const samples = await prisma.kostenstellenTarif.findMany({
      take: 5,
      orderBy: { name: 'asc' }
    });
    
    samples.forEach(s => {
      console.log(`  ${s.name} (${s.fteType}):`);
      console.log(`    yearly_rates: ${JSON.stringify(s.yearlyRates)}`);
    });
    
    console.log('\n🎉 Done! All 2025 rates copied to 2026 for Kostenstellen Tarif');
    
  } catch (error) {
    console.error('❌ Error:', error);
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}

copyYearlyRatesKostenstellen();
