import { withApiGuard } from "@/lib/api-guard";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// Force dynamic rendering - disable all caching and prerendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

async function _POST() {
  try {
    const adminUser = await prisma.user.findFirst({
      where: { isActive: true },
    });

    if (!adminUser) {
      return NextResponse.json(
        { error: "No active user found. Please create a user first." },
        { status: 400 }
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      // Get current date and calculate dates aligned with common filter boundaries
      const now = new Date();
      const currentYear = now.getFullYear();
      const currentMonth = now.getMonth(); // 0-11

      // Program: Full current year (Jan 1 - Dec 31)
      const programStart = new Date(currentYear, 0, 1);
      const programEnd = new Date(currentYear, 11, 31);

      // Projects: Start at beginning of current month, end in future months
      const project1Start = new Date(currentYear, currentMonth, 1);
      const project1End = new Date(currentYear, currentMonth + 5, 0); // End of month +4

      const project2Start = new Date(currentYear, currentMonth, 1);
      const project2End = new Date(currentYear, currentMonth + 4, 0); // End of month +3

      const project3Start = new Date(currentYear, currentMonth, 1);
      const project3End = new Date(currentYear, currentMonth + 3, 0); // End of month +2

      // Teams: Align with current month
      const teamStart = new Date(currentYear, currentMonth, 1);
      const teamEnd = new Date(currentYear, currentMonth + 5, 0);

      // Epics: Start at beginning of current month
      const epic1Start = new Date(currentYear, currentMonth, 1);
      const epic1End = new Date(currentYear, currentMonth + 2, 0);

      const epic2Start = new Date(currentYear, currentMonth, 1);
      const epic2End = new Date(currentYear, currentMonth + 4, 0);

      // PIs: Start at beginning of current month, 10-week duration
      const pi1Start = new Date(currentYear, currentMonth, 1);
      const pi1End = new Date(pi1Start);
      pi1End.setDate(pi1Start.getDate() + 69); // 10 weeks

      const pi2Start = new Date(pi1End);
      pi2Start.setDate(pi1End.getDate() + 1);
      const pi2End = new Date(pi2Start);
      pi2End.setDate(pi2Start.getDate() + 69);

      // Sprint dates - 2-week sprints starting from PI start
      const sprint1Start = new Date(pi1Start);
      const sprint1End = new Date(sprint1Start);
      sprint1End.setDate(sprint1Start.getDate() + 13); // 2 weeks

      // Cost plan: Current or next month
      const costPlanMonth = (currentMonth + 1) % 12;
      const costPlanYear = costPlanMonth === 0 ? currentYear + 1 : currentYear;

      // 1. CREATE PROGRAM
      // Calculate program phase dates (Initialization: Jan-Feb, Execution: Mar-Nov, Closure: Dec)
      const programInitStart = new Date(currentYear, 0, 1); // Jan 1
      const programInitEnd = new Date(currentYear, 1, 28); // End of Feb
      const programExecStart = new Date(currentYear, 2, 1); // Mar 1
      const programExecEnd = new Date(currentYear, 10, 30); // End of Nov
      const programClosureStart = new Date(currentYear, 11, 1); // Dec 1
      const programClosureEnd = new Date(currentYear, 11, 31); // Dec 31

      const program = await tx.program.create({
        data: {
          name: `Digitale Transformation ${currentYear}`,
          programShortcut: `DT${currentYear}`,
          description: "Umfassende Digitalisierung der Geschäftsprozesse",
          status: "active",
          startDate: programStart,
          endDate: programEnd,
          initializationStartDate: programInitStart,
          initializationEndDate: programInitEnd,
          executionStartDate: programExecStart,
          executionEndDate: programExecEnd,
          closureStartDate: programClosureStart,
          closureEndDate: programClosureEnd,
          totalBudget: 5000000,
          programManager: "Dr. Schmidt, Thomas",
          priority: "high",
          attendanceFactor: 0.85,
          dailyHours: 8.4,
          piCadence: 10,
          isActive: true,
        },
      });

      // 2. CREATE PROJECTS
      // Calculate project phase dates based on project durations
      // Project 1: 5-month project (Init: 1 month, Exec: 3 months, Closure: 1 month)
      const p1InitStart = new Date(project1Start);
      const p1InitEnd = new Date(currentYear, currentMonth, 30); // End of month 1
      const p1ExecStart = new Date(currentYear, currentMonth + 1, 1); // Start of month 2
      const p1ExecEnd = new Date(currentYear, currentMonth + 3, 30); // End of month 4
      const p1ClosureStart = new Date(currentYear, currentMonth + 4, 1); // Start of month 5
      const p1ClosureEnd = new Date(project1End);

      // Project 2: 4-month project (Init: 2 weeks, Exec: 3 months, Closure: 2 weeks)
      const p2InitStart = new Date(project2Start);
      const p2InitEnd = new Date(currentYear, currentMonth, 15); // Mid-month 1
      const p2ExecStart = new Date(currentYear, currentMonth, 16); // Mid-month 1
      const p2ExecEnd = new Date(currentYear, currentMonth + 3, 15); // Mid-month 4
      const p2ClosureStart = new Date(currentYear, currentMonth + 3, 16); // Mid-month 4
      const p2ClosureEnd = new Date(project2End);

      // Project 3: 3-month project (Init: 2 weeks, Exec: 2 months, Closure: 2 weeks)
      const p3InitStart = new Date(project3Start);
      const p3InitEnd = new Date(currentYear, currentMonth, 15); // Mid-month 1
      const p3ExecStart = new Date(currentYear, currentMonth, 16); // Mid-month 1
      const p3ExecEnd = new Date(currentYear, currentMonth + 2, 15); // Mid-month 3
      const p3ClosureStart = new Date(currentYear, currentMonth + 2, 16); // Mid-month 3
      const p3ClosureEnd = new Date(project3End);

      const projects = await Promise.all([
        tx.project.create({
          data: {
            name: "Cloud Migration",
            internalId: "DT-CLOUD-001",
            description: "Migration der On-Premise Systeme in die Cloud",
            programId: program.id,
            projectType: "internal",
            status: "active",
            startDate: project1Start,
            endDate: project1End,
            initializationStartDate: p1InitStart,
            initializationEndDate: p1InitEnd,
            executionStartDate: p1ExecStart,
            executionEndDate: p1ExecEnd,
            closureStartDate: p1ClosureStart,
            closureEndDate: p1ClosureEnd,
            budget: 2000000,
            projectManager: "Müller, Anna",
            priority: "high",
            progress: 25,
            isActive: true,
          },
        }),
        tx.project.create({
          data: {
            name: "CRM-System Einführung",
            internalId: "DT-CRM-002",
            description: "Implementierung eines neuen CRM Systems",
            programId: program.id,
            projectType: "internal",
            status: "active",
            startDate: project2Start,
            endDate: project2End,
            initializationStartDate: p2InitStart,
            initializationEndDate: p2InitEnd,
            executionStartDate: p2ExecStart,
            executionEndDate: p2ExecEnd,
            closureStartDate: p2ClosureStart,
            closureEndDate: p2ClosureEnd,
            budget: 1500000,
            projectManager: "Weber, Michael",
            priority: "high",
            progress: 15,
            isActive: true,
          },
        }),
        tx.project.create({
          data: {
            name: "Cyber Security Initiative",
            internalId: "DT-SEC-003",
            description: "Verstärkung der IT-Sicherheitsmassnahmen",
            programId: program.id,
            projectType: "internal",
            status: "active",
            startDate: project3Start,
            endDate: project3End,
            initializationStartDate: p3InitStart,
            initializationEndDate: p3InitEnd,
            executionStartDate: p3ExecStart,
            executionEndDate: p3ExecEnd,
            closureStartDate: p3ClosureStart,
            closureEndDate: p3ClosureEnd,
            budget: 800000,
            projectManager: "Fischer, Sarah",
            priority: "critical",
            progress: 30,
            isActive: true,
          },
        }),
      ]);

      // 3. CREATE TEAMS
      const teams = await Promise.all([
        tx.team.create({
          data: {
            name: "Cloud Infrastructure Team",
            programId: program.id,
            projectId: projects[0].id,
            description: "Verantwortlich für Cloud-Architektur",
            startDate: teamStart,
            endDate: teamEnd,
            isActive: true,
          },
        }),
        tx.team.create({
          data: {
            name: "CRM Development Team",
            programId: program.id,
            projectId: projects[1].id,
            description: "Entwicklungsteam für CRM-System",
            startDate: teamStart,
            endDate: teamEnd,
            isActive: true,
          },
        }),
        tx.team.create({
          data: {
            name: "Security Team",
            programId: program.id,
            projectId: projects[2].id,
            description: "IT-Sicherheit und Compliance",
            startDate: teamStart,
            endDate: teamEnd,
            isActive: true,
          },
        }),
      ]);

      // 4. CREATE ROLES
      const roles = await Promise.all([
        tx.role.create({
          data: {
            name: "Solution Architect",
            description: "Technische Architektur",
            type: "intern",
            isActive: true,
          },
        }),
        tx.role.create({
          data: {
            name: "Senior Developer",
            description: "Erfahrener Entwickler",
            type: "intern",
            isActive: true,
          },
        }),
        tx.role.create({
          data: {
            name: "Developer",
            description: "Entwickler",
            type: "intern",
            isActive: true,
          },
        }),
        tx.role.create({
          data: {
            name: "QA Engineer",
            description: "Quality Assurance",
            type: "intern",
            isActive: true,
          },
        }),
      ]);

      // 5. CREATE STANDARD COST PROFILE CATEGORIES
      const categories = await Promise.all([
        tx.standardCostProfileCategory.create({
          data: {
            name: "Architecture",
            description: "Architecture and system design roles",
            orderIndex: 1,
            isActive: true,
          },
        }),
        tx.standardCostProfileCategory.create({
          data: {
            name: "Development",
            description: "Software development roles",
            orderIndex: 2,
            isActive: true,
          },
        }),
        tx.standardCostProfileCategory.create({
          data: {
            name: "Testing",
            description: "Quality assurance and testing roles",
            orderIndex: 3,
            isActive: true,
          },
        }),
        tx.standardCostProfileCategory.create({
          data: {
            name: "Management",
            description: "Project and program management roles",
            orderIndex: 4,
            isActive: true,
          },
        }),
      ]);

      console.log(
        `Created ${categories.length} standard cost profile categories`
      );

      // 6. CREATE STANDARD COST PROFILES
      const costProfiles = await Promise.all([
        tx.standardCostProfile.create({
          data: {
            name: "Senior Architect Profile",
            internalId: "ARCH-001",
            category: "Architecture",
            defaultFteType: "intern",
            yearlyRates: { [currentYear.toString()]: 180 },
            isActive: true,
          },
        }),
        tx.standardCostProfile.create({
          data: {
            name: "Senior Developer Profile",
            internalId: "DEV-SR-001",
            category: "Development",
            defaultFteType: "intern",
            yearlyRates: { [currentYear.toString()]: 150 },
            isActive: true,
          },
        }),
        tx.standardCostProfile.create({
          data: {
            name: "Developer Profile",
            internalId: "DEV-001",
            category: "Development",
            defaultFteType: "intern",
            yearlyRates: { [currentYear.toString()]: 120 },
            isActive: true,
          },
        }),
      ]);

      // 7. CREATE COST RATES
      const costRates = await Promise.all([
        tx.costRate.create({
          data: {
            name: "Architect Rate 2025",
            programId: program.id,
            standardCostProfileId: costProfiles[0].id,
            billingRate: 180,
            validFrom: programStart,
            validTo: programEnd,
            rateType: "standard",
            isEpmz: false,
            isActive: true,
          },
        }),
        tx.costRate.create({
          data: {
            name: "Senior Developer Rate 2025",
            programId: program.id,
            standardCostProfileId: costProfiles[1].id,
            billingRate: 150,
            validFrom: programStart,
            validTo: programEnd,
            rateType: "standard",
            isEpmz: false,
            isActive: true,
          },
        }),
        tx.costRate.create({
          data: {
            name: "Developer Rate 2025",
            programId: program.id,
            standardCostProfileId: costProfiles[2].id,
            billingRate: 120,
            validFrom: programStart,
            validTo: programEnd,
            rateType: "standard",
            isEpmz: false,
            isActive: true,
          },
        }),
      ]);

      // 8. CREATE TEAM COST RATE ASSIGNMENTS
      const teamCostRateAssignments = await Promise.all([
        // Team 0 (Cloud Infrastructure) gets Architect and Senior Developer rates
        tx.teamCostRateAssignment.create({
          data: {
            teamId: teams[0].id,
            costRateId: costRates[0].id, // Architect
            programId: program.id,
            isActive: true,
          },
        }),
        tx.teamCostRateAssignment.create({
          data: {
            teamId: teams[0].id,
            costRateId: costRates[1].id, // Senior Developer
            programId: program.id,
            isActive: true,
          },
        }),
        // Team 1 (CRM Development) gets Senior Developer and Developer rates
        tx.teamCostRateAssignment.create({
          data: {
            teamId: teams[1].id,
            costRateId: costRates[1].id, // Senior Developer
            programId: program.id,
            isActive: true,
          },
        }),
        tx.teamCostRateAssignment.create({
          data: {
            teamId: teams[1].id,
            costRateId: costRates[2].id, // Developer
            programId: program.id,
            isActive: true,
          },
        }),
        // Team 2 (Security Team) gets Architect rate
        tx.teamCostRateAssignment.create({
          data: {
            teamId: teams[2].id,
            costRateId: costRates[0].id, // Architect
            programId: program.id,
            isActive: true,
          },
        }),
      ]);

      // 9. CREATE COST CENTERS
      const costCenters = await Promise.all([
        tx.costCenter.create({
          data: {
            name: "IT-Entwicklung",
            programId: program.id,
            description: "Kostenstelle für Software-Entwicklung",
            type: "LBC",
            dlv: "DLV-001",
            budget: 2000000,
            currency: "CHF",
            approvalStatus: "freigegeben",
            isActive: true,
          },
        }),
        tx.costCenter.create({
          data: {
            name: "IT-Infrastruktur",
            programId: program.id,
            description: "Kostenstelle für IT-Infrastruktur",
            type: "LBC",
            dlv: "DLV-002",
            budget: 1500000,
            currency: "CHF",
            approvalStatus: "freigegeben",
            isActive: true,
          },
        }),
      ]);

      // 10. CREATE KOSTENSTELLEN TARIF
      const kostenstellenTarif = await Promise.all([
        tx.kostenstellenTarif.create({
          data: {
            costCenterId: "KST001",
            name: "IT-Entwicklung",
            mainDepartment: "IT",
            yearlyRates: {
              [(currentYear - 1).toString()]: 155.0,
              [currentYear.toString()]: 160.0,
              [(currentYear + 1).toString()]: 165.0,
            },
            fteType: "intern",
            isActive: true,
          },
        }),
        tx.kostenstellenTarif.create({
          data: {
            costCenterId: "KST002",
            name: "IT-Infrastruktur",
            mainDepartment: "IT",
            yearlyRates: {
              [(currentYear - 1).toString()]: 145.0,
              [currentYear.toString()]: 150.0,
              [(currentYear + 1).toString()]: 155.0,
            },
            fteType: "intern",
            isActive: true,
          },
        }),
      ]);

      // 11. CREATE MITARBEITER
      const mitarbeiter = await Promise.all([
        tx.mitarbeiter.create({
          data: {
            personalNumber: "P001",
            lastName: "Müller",
            firstName: "Hans",
            email: "hans.mueller@example.com",
            anstellung: "intern",
            costCenters: { [currentYear.toString()]: "KST001" },
            isActive: true,
          },
        }),
        tx.mitarbeiter.create({
          data: {
            personalNumber: "P002",
            lastName: "Schmidt",
            firstName: "Anna",
            email: "anna.schmidt@example.com",
            anstellung: "extern",
            supplier: "External Corp",
            costCenters: { [currentYear.toString()]: "KST001" },
            isActive: true,
          },
        }),
        tx.mitarbeiter.create({
          data: {
            personalNumber: "P003",
            lastName: "Weber",
            firstName: "Thomas",
            email: "thomas.weber@example.com",
            anstellung: "intern",
            costCenters: { [currentYear.toString()]: "KST002" },
            isActive: true,
          },
        }),
      ]);

      // 12. CREATE EPICS
      const epics = await Promise.all([
        tx.epic.create({
          data: {
            name: "Cloud Infrastructure Setup",
            pspElements: ["PSP-CLOUD-INFRA-001"],
            programId: program.id,
            projectId: projects[0].id,
            costCenterId: costCenters[0].id,
            description: "Aufbau der Cloud-Infrastruktur",
            type: "personal_team",
            releaseStatus: "implementing",
            startDate: epic1Start,
            endDate: epic1End,
            isActive: true,
          },
        }),
        tx.epic.create({
          data: {
            name: "Application Migration",
            pspElements: ["PSP-CLOUD-MIGRATE-002"],
            programId: program.id,
            projectId: projects[0].id,
            costCenterId: costCenters[0].id,
            description: "Migration der Anwendungen",
            type: "personal_team",
            releaseStatus: "implementing",
            startDate: epic2Start,
            endDate: epic2End,
            isActive: true,
          },
        }),
        tx.epic.create({
          data: {
            name: "CRM Core Module",
            pspElements: ["PSP-CRM-CORE-001"],
            programId: program.id,
            projectId: projects[1].id,
            costCenterId: costCenters[0].id,
            description: "Implementierung CRM-Kernfunktionen",
            type: "personal_team",
            releaseStatus: "implementing",
            startDate: epic1Start,
            endDate: epic2End,
            isActive: true,
          },
        }),
        tx.epic.create({
          data: {
            name: "CRM Integration",
            pspElements: ["PSP-CRM-INTEG-002"],
            programId: program.id,
            projectId: projects[1].id,
            costCenterId: costCenters[0].id,
            description: "Integration mit bestehenden Systemen",
            type: "personal_team",
            releaseStatus: "backlog",
            startDate: epic2Start,
            endDate: epic2End,
            isActive: true,
          },
        }),
        tx.epic.create({
          data: {
            name: "Security Framework",
            pspElements: ["PSP-SEC-FRAME-001"],
            programId: program.id,
            projectId: projects[2].id,
            costCenterId: costCenters[1].id,
            description: "Aufbau Security Framework",
            type: "personal_team",
            releaseStatus: "implementing",
            startDate: epic1Start,
            endDate: epic2End,
            isActive: true,
          },
        }),
        tx.epic.create({
          data: {
            name: "Penetration Testing",
            pspElements: ["PSP-SEC-PENTEST-002"],
            programId: program.id,
            projectId: projects[2].id,
            costCenterId: costCenters[1].id,
            description: "Durchführung Penetrationstests",
            type: "personal_team",
            releaseStatus: "backlog",
            startDate: epic2Start,
            endDate: epic2End,
            isActive: true,
          },
        }),
        tx.epic.create({
          data: {
            name: "Mobile App iOS",
            pspElements: ["PSP-MOBILE-IOS-001"],
            programId: program.id,
            projectId: projects[2].id,
            costCenterId: costCenters[0].id,
            description: "Entwicklung iOS Mobile App",
            type: "personal_team",
            releaseStatus: "implementing",
            startDate: epic1Start,
            endDate: epic2End,
            isActive: true,
          },
        }),
        tx.epic.create({
          data: {
            name: "Mobile App Android",
            pspElements: ["PSP-MOBILE-AND-002"],
            programId: program.id,
            projectId: projects[2].id,
            costCenterId: costCenters[0].id,
            description: "Entwicklung Android Mobile App",
            type: "personal_team",
            releaseStatus: "implementing",
            startDate: epic2Start,
            endDate: epic2End,
            isActive: true,
          },
        }),
      ]);

      // 13. CREATE PROGRAM INCREMENTS
      const programIncrements = await Promise.all([
        tx.programIncrement.create({
          data: {
            name: `PI ${currentYear}.1`,
            programId: program.id,
            startDate: pi1Start,
            endDate: pi1End,
            isActive: true,
          },
        }),
        tx.programIncrement.create({
          data: {
            name: `PI ${currentYear}.2`,
            programId: program.id,
            startDate: pi2Start,
            endDate: pi2End,
            isActive: true,
          },
        }),
      ]);

      // 14. CREATE SPRINTS
      const sprints = [];
      for (let i = 0; i < 2; i++) {
        for (let j = 0; j < 5; j++) {
          const sprintStart = new Date(programIncrements[i].startDate);
          sprintStart.setDate(sprintStart.getDate() + j * 14);
          const sprintEnd = new Date(sprintStart);
          sprintEnd.setDate(sprintEnd.getDate() + 13);

          sprints.push(
            await tx.sprint.create({
              data: {
                name: `Sprint ${i * 5 + j + 1}`,
                programIncrementId: programIncrements[i].id,
                startDate: sprintStart,
                endDate: sprintEnd,
                isActive: true,
              },
            })
          );
        }
      }

      // 15. CREATE RESOURCE PLANS (sample for first team)
      const resourcePlans = [];
      for (let i = 0; i < 3; i++) {
        resourcePlans.push(
          await tx.resourcePlan.create({
            data: {
              programId: program.id,
              projectId: projects[0].id,
              teamId: teams[0].id,
              roleId: roles[i % roles.length].id,
              costRateId: costRates[i % costRates.length].id,
              utilizationPercentage: 100,
              planningLevel: "rough",
              fteType: "intern",
              mitarbeiterId: mitarbeiter[i].id,
              costCenter: "KST001",
              planningDate: pi1Start,
              sprintId: sprints[0].id,
              piId: programIncrements[0].id,
              calculatedCosts: 150 * 8.4 * 20,
              isActive: true,
            },
          })
        );
      }

      // 16. CREATE ACTUAL HOURS (sample data from beginning of current month to now)
      const actualHours = [];
      const actualHoursStart = new Date(currentYear, currentMonth, 1); // 1st of current month
      const today = new Date();
      let dayCount = 0;
      for (
        let date = new Date(actualHoursStart);
        date <= today && dayCount < 100; // Allow up to 100 working days
        date.setDate(date.getDate() + 1)
      ) {
        if (date.getDay() !== 0 && date.getDay() !== 6) {
          for (let i = 0; i < 2; i++) {
            const employee = mitarbeiter[i];
            const epic = epics[i % epics.length];
            const role = roles[i % roles.length];
            const hours = 6 + Math.random() * 2.5;
            actualHours.push(
              await tx.actualHour.create({
                data: {
                  programId: program.id,
                  projectId: epic.projectId!,
                  bookingDate: new Date(date),
                  employeeName: `${employee.lastName}, ${employee.firstName}`,
                  pspElement: epic.pspElements[0] || null,
                  epicName: epic.name,
                  serviceType: "Entwicklung",
                  roleName: role.name,
                  fteType: employee.anstellung,
                  hours: hours,
                  calculatedCosts: hours * 150,
                  hasErrors: false,
                  importDate: new Date(),
                  isActive: true,
                },
              })
            );
          }
          dayCount++;
        }
      }

      // 17. CREATE BUDGETS
      const budgets = await Promise.all([
        tx.budget.create({
          data: {
            name: "Personal Budget 2025",
            programId: program.id,
            year: currentYear,
            fiscalYear: currentYear,
            amount: 3500000,
            approvedAmount: 3500000,
            description: "Gesamtbudget für Personalkosten",
            status: "planned",
            isActive: true,
          },
        }),
        tx.budget.create({
          data: {
            name: "Infrastruktur Budget 2025",
            programId: program.id,
            projectId: projects[0].id,
            year: currentYear,
            fiscalYear: currentYear,
            amount: 1500000,
            approvedAmount: 1500000,
            description: "Budget für IT-Infrastruktur",
            status: "planned",
            isActive: true,
          },
        }),
      ]);

      // 18. CREATE SERVICE TYPE MAPPINGS
      const serviceTypeMappings = await Promise.all([
        tx.serviceTypeMapping.create({
          data: {
            programId: program.id,
            serviceType: "Entwicklung",
            roleId: roles[0].id,
            roleName: roles[0].name,
            standardCostProfileId: costProfiles[0].id,
            fteType: "intern",
            description: "Mapping für Entwicklung",
            isActive: true,
          },
        }),
        tx.serviceTypeMapping.create({
          data: {
            programId: program.id,
            serviceType: "Testing",
            roleId: roles[3].id,
            roleName: roles[3].name,
            standardCostProfileId: costProfiles[2].id,
            fteType: "intern",
            description: "Mapping für Testing",
            isActive: true,
          },
        }),
      ]);

      // 19. CREATE USER PERMISSIONS
      const userPermissions = await tx.userPermission.create({
        data: {
          userId: adminUser.id,
          programId: program.id,
          role: "pmo_admin",
          grantedBy: adminUser.id,
          isActive: true,
        },
      });

      // 20. CREATE COST PLANS (Sachmittelplanung)
      const costPlans = await Promise.all([
        tx.costPlan.create({
          data: {
            programId: program.id,
            projectId: projects[0].id,
            epicId: epics[0].id,
            name: "Cloud Infrastruktur Lizenzen",
            description: "AWS Cloud-Lizenzen und Services",
            costCategory: "Lizenzen",
            supplier: "Amazon Web Services",
            subject: "Cloud Infrastructure",
            contractValue: 150000,
            amount: 12500,
            periodType: "month",
            month: costPlanMonth,
            year: costPlanYear,
            status: "planned",
            isActive: true,
          },
        }),
        tx.costPlan.create({
          data: {
            programId: program.id,
            projectId: projects[0].id,
            epicId: epics[0].id,
            name: "Schulungskosten Migration",
            description: "Schulungen für Cloud-Migration",
            costCategory: "Schulung",
            supplier: "TechTraining GmbH",
            subject: "AWS Training",
            contractValue: 25000,
            amount: 25000,
            periodType: "total",
            year: costPlanYear,
            status: "planned",
            isActive: true,
          },
        }),
        tx.costPlan.create({
          data: {
            programId: program.id,
            projectId: projects[1].id,
            epicId: epics[2].id,
            name: "CRM Software Lizenz",
            description: "Salesforce Enterprise Lizenzen",
            costCategory: "Software",
            supplier: "Salesforce",
            subject: "CRM Licenses",
            contractValue: 180000,
            amount: 15000,
            periodType: "month",
            month: costPlanMonth,
            year: costPlanYear,
            status: "planned",
            isActive: true,
          },
        }),
        tx.costPlan.create({
          data: {
            programId: program.id,
            projectId: projects[1].id,
            name: "Externe Beratung CRM",
            description: "CRM Implementierungsberatung",
            costCategory: "Beratung",
            supplier: "Consulting Partners AG",
            subject: "CRM Implementation",
            contractValue: 80000,
            amount: 20000,
            periodType: "year",
            year: costPlanYear,
            status: "accrued",
            isActive: true,
          },
        }),
        tx.costPlan.create({
          data: {
            programId: program.id,
            projectId: projects[2].id,
            name: "Security Tools",
            description: "Security Monitoring und Scanning Tools",
            costCategory: "Software",
            supplier: "Security Solutions Inc",
            subject: "Security Infrastructure",
            contractValue: 45000,
            amount: 3750,
            periodType: "month",
            month: costPlanMonth,
            year: costPlanYear,
            status: "planned",
            isActive: true,
          },
        }),
      ]);

      return {
        programs: 1,
        projects: projects.length,
        teams: teams.length,
        roles: roles.length,
        categories: categories.length,
        costProfiles: costProfiles.length,
        costRates: costRates.length,
        teamCostRateAssignments: teamCostRateAssignments.length,
        costCenters: costCenters.length,
        kostenstellenTarif: kostenstellenTarif.length,
        mitarbeiter: mitarbeiter.length,
        epics: epics.length,
        programIncrements: programIncrements.length,
        sprints: sprints.length,
        resourcePlans: resourcePlans.length,
        actualHours: actualHours.length,
        budgets: budgets.length,
        serviceTypeMappings: serviceTypeMappings.length,
        costPlans: costPlans.length,
        userPermissions: 1,
      };
    });

    return NextResponse.json({
      success: true,
      message: "Testdaten erfolgreich erstellt!",
      summary: result,
    });
  } catch (error) {
    console.error("Error seeding data:", error);
    return NextResponse.json(
      {
        error: "Failed to seed data",
        details: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}


export const POST = withApiGuard(_POST);
