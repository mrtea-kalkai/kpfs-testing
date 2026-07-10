import { prisma } from '../lib/prisma';

async function copyYearlyRates() {
  try {
    console.log('📊 Fetching standard_cost_profiles...');
    
    const profiles = await prisma.standardCostProfile.findMany();
    
    console.log(`Found ${profiles.length} profiles\n`);
    
    let updatedCount = 0;
    let skippedCount = 0;
    
    for (const profile of profiles) {
      const yearlyRates = profile.yearlyRates as any;
      
      // Check if yearlyRates exists and has 2025 data
      if (yearlyRates && typeof yearlyRates === 'object' && yearlyRates['2025']) {
        const rate2025 = yearlyRates['2025'];
        
        // Check if 2026 already exists
        if (yearlyRates['2026']) {
          console.log(`  ⏭️  Skipped: ${profile.name} (2026 already exists)`);
          skippedCount++;
        } else {
          // Copy 2025 to 2026
          const updatedRates = {
            ...yearlyRates,
            '2026': rate2025
          };
          
          await prisma.standardCostProfile.update({
            where: { id: profile.id },
            data: { yearlyRates: updatedRates }
          });
          
          console.log(`  ✅ Updated: ${profile.name} - 2025: ${rate2025} → 2026: ${rate2025}`);
          updatedCount++;
        }
      } else {
        console.log(`  ⚠️  No 2025 data: ${profile.name}`);
        skippedCount++;
      }
    }
    
    console.log('\n' + '='.repeat(50));
    console.log(`✅ Updated: ${updatedCount} profiles`);
    console.log(`⏭️  Skipped: ${skippedCount} profiles`);
    console.log('='.repeat(50));
    
    // Verify a few samples
    console.log('\n📋 Sample verification (first 5):');
    const samples = await prisma.standardCostProfile.findMany({
      take: 5,
      orderBy: { name: 'asc' }
    });
    
    samples.forEach(s => {
      console.log(`  ${s.name}:`);
      console.log(`    yearly_rates: ${JSON.stringify(s.yearlyRates)}`);
    });
    
    console.log('\n🎉 Done! All 2025 rates copied to 2026');
    
  } catch (error) {
    console.error('❌ Error:', error);
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}

copyYearlyRates();
