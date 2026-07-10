import { withApiGuard } from "@/lib/api-guard";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// Force dynamic rendering - disable all caching and prerendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

async function _GET() {
  try {
    // Check if any programs exist (indicator that data has been seeded)
    const programCount = await prisma.program.count();
    const projectCount = await prisma.project.count();
    const teamCount = await prisma.team.count();

    const hasData = programCount > 0 || projectCount > 0 || teamCount > 0;

    return NextResponse.json({
      hasData,
      counts: {
        programs: programCount,
        projects: projectCount,
        teams: teamCount,
      },
    });
  } catch (error) {
    console.error("Error checking data existence:", error);
    return NextResponse.json(
      { error: "Failed to check data existence" },
      { status: 500 }
    );
  }
}


export const GET = withApiGuard(_GET);
