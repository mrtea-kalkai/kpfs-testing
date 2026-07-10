"use client";

import { useRef, useMemo, useState, useEffect } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Briefcase } from "lucide-react";
import { ChfInput } from "@/components/ui/chf-input";
import { ServiceType, ProjectDTO } from "@/lib/types";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

interface YearlyBudget {
  budget: number;
  approvedBudget: number;
}

interface ServiceTypeBudget {
  totalBudget: number;
  totalApprovedBudget: number;
  yearlyBudgets: Record<number, YearlyBudget>;
}

interface BudgetDataState {
  programBudgets: Record<ServiceType, ServiceTypeBudget>;
  projectBudgets: Record<string, Record<ServiceType, ServiceTypeBudget>>;
}

interface BudgetProjectTabProps {
  projects: ProjectDTO[];
  years: number[];
  allYears: number[]; // All years of the program (unfiltered) for validation
  budgetData: BudgetDataState;
  updateBudgetValue: (path: string, value: number) => void;
  isProjectYearEditable: (project: ProjectDTO, year: number) => boolean;
  viewFilter: "all" | "budget" | "approved";
  onViewFilterChange: (filter: "all" | "budget" | "approved") => void;
}

// Column widths for consistent alignment
const COL_WIDTH_TYPE = 150;
const COL_WIDTH_TOTAL = 170;
const COL_WIDTH_YEAR = 180;

export default function BudgetProjectTab({
  projects,
  years,
  allYears,
  budgetData,
  updateBudgetValue,
  isProjectYearEditable,
  viewFilter,
  onViewFilterChange,
}: BudgetProjectTabProps) {
  // Refs for all scrollable containers - using array to store multiple refs
  const scrollRefsRef = useRef<(HTMLDivElement | null)[]>([]);
  const [scrollLeft, setScrollLeft] = useState(0);
  
  // Synchronized scrolling via shared state - apply to all scroll containers
  useEffect(() => {
    scrollRefsRef.current.forEach((el) => {
      if (el) el.scrollLeft = scrollLeft;
    });
  }, [scrollLeft]);

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    setScrollLeft(e.currentTarget.scrollLeft);
  };

  // Register scroll ref for a project at given index
  const registerScrollRef = (index: number) => (el: HTMLDivElement | null) => {
    scrollRefsRef.current[index] = el;
  };
  
  // Determine which columns to show based on filter
  const showBudget = viewFilter === "all" || viewFilter === "budget";
  const showApproved = viewFilter === "all" || viewFilter === "approved";
  
  // Year column width stays constant
  const yearColWidth = COL_WIDTH_YEAR * 2;

  const formatCHF = (value: number) => {
    return `CHF ${value.toLocaleString("de-CH")}`;
  };

  return (
    <TooltipProvider>
      <div className="space-y-8">
        {projects.map((project, index) => {
          if (!project.id) return null;
          
          return (
            <ProjectBudgetCard
              key={project.id}
              project={project}
              years={years}
              allYears={allYears}
              budgetData={budgetData}
              updateBudgetValue={updateBudgetValue}
              isProjectYearEditable={isProjectYearEditable}
              showBudget={showBudget}
              showApproved={showApproved}
              viewFilter={viewFilter}
              onViewFilterChange={onViewFilterChange}
              yearColWidth={yearColWidth}
              formatCHF={formatCHF}
              scrollRef={registerScrollRef(index)}
              onScroll={handleScroll}
            />
          );
        })}
      </div>
    </TooltipProvider>
  );
}

interface ProjectBudgetCardProps {
  project: ProjectDTO;
  years: number[];
  allYears: number[]; // All years of the program (unfiltered) for validation
  budgetData: BudgetDataState;
  updateBudgetValue: (path: string, value: number) => void;
  isProjectYearEditable: (project: ProjectDTO, year: number) => boolean;
  showBudget: boolean;
  showApproved: boolean;
  viewFilter: "all" | "budget" | "approved";
  onViewFilterChange: (value: "all" | "budget" | "approved") => void;
  yearColWidth: number;
  formatCHF: (value: number) => string;
  scrollRef: (el: HTMLDivElement | null) => void;
  onScroll: (e: React.UIEvent<HTMLDivElement>) => void;
}

function ProjectBudgetCard({
  project,
  years,
  allYears,
  budgetData,
  updateBudgetValue,
  isProjectYearEditable,
  showBudget,
  showApproved,
  viewFilter,
  onViewFilterChange,
  yearColWidth,
  formatCHF,
  scrollRef,
  onScroll,
}: ProjectBudgetCardProps) {
  const projectId = project.id!;
  const projectBudgets = budgetData.projectBudgets[projectId];

  // Validation logic for this project's budgets
  // Use allYears to calculate sums across ALL years for validation, not just visible ones
  const validation = useMemo(() => {
    const result: {
      eigenleistung: {
        totalBudget: number;
        totalApprovedBudget: number;
        yearlyBudgetSum: number;
        yearlyApprovedSum: number;
        budgetExceeded: boolean;
        budgetDelta: number;
        approvedTotalExceeded: boolean;
        approvedTotalDelta: number;
        approvedYearExceeded: Record<number, boolean>;
        approvedYearDelta: Record<number, number>;
        approvedYearlySumExceeded: boolean;
        approvedYearlySumDelta: number;
        hasTotalBudget: boolean;
        hasTotalApproved: boolean;
      };
      fremdleistung: {
        totalBudget: number;
        totalApprovedBudget: number;
        yearlyBudgetSum: number;
        yearlyApprovedSum: number;
        budgetExceeded: boolean;
        budgetDelta: number;
        approvedTotalExceeded: boolean;
        approvedTotalDelta: number;
        approvedYearExceeded: Record<number, boolean>;
        approvedYearDelta: Record<number, number>;
        approvedYearlySumExceeded: boolean;
        approvedYearlySumDelta: number;
        hasTotalBudget: boolean;
        hasTotalApproved: boolean;
      };
      combined: {
        totalBudget: number;
        totalApprovedBudget: number;
        yearlyBudgetSum: number;
        yearlyApprovedSum: number;
        budgetExceeded: boolean;
        budgetDelta: number;
        approvedTotalExceeded: boolean;
        approvedTotalDelta: number;
        approvedYearExceeded: Record<number, boolean>;
        approvedYearDelta: Record<number, number>;
        approvedYearlySumExceeded: boolean;
        approvedYearlySumDelta: number;
        hasTotalBudget: boolean;
        hasTotalApproved: boolean;
      };
    } = {
      eigenleistung: {
        totalBudget: 0,
        totalApprovedBudget: 0,
        yearlyBudgetSum: 0,
        yearlyApprovedSum: 0,
        budgetExceeded: false,
        budgetDelta: 0,
        approvedTotalExceeded: false,
        approvedTotalDelta: 0,
        approvedYearExceeded: {},
        approvedYearDelta: {},
        approvedYearlySumExceeded: false,
        approvedYearlySumDelta: 0,
        hasTotalBudget: false,
        hasTotalApproved: false,
      },
      fremdleistung: {
        totalBudget: 0,
        totalApprovedBudget: 0,
        yearlyBudgetSum: 0,
        yearlyApprovedSum: 0,
        budgetExceeded: false,
        budgetDelta: 0,
        approvedTotalExceeded: false,
        approvedTotalDelta: 0,
        approvedYearExceeded: {},
        approvedYearDelta: {},
        approvedYearlySumExceeded: false,
        approvedYearlySumDelta: 0,
        hasTotalBudget: false,
        hasTotalApproved: false,
      },
      combined: {
        totalBudget: 0,
        totalApprovedBudget: 0,
        yearlyBudgetSum: 0,
        yearlyApprovedSum: 0,
        budgetExceeded: false,
        budgetDelta: 0,
        approvedTotalExceeded: false,
        approvedTotalDelta: 0,
        approvedYearExceeded: {},
        approvedYearDelta: {},
        approvedYearlySumExceeded: false,
        approvedYearlySumDelta: 0,
        hasTotalBudget: false,
        hasTotalApproved: false,
      },
    };

    if (!projectBudgets) return result;

    (["eigenleistung", "fremdleistung"] as ServiceType[]).forEach((serviceType) => {
      const data = projectBudgets[serviceType];
      if (!data) return;

      const totalBudget = data.totalBudget || 0;
      const totalApproved = data.totalApprovedBudget || 0;

      let yearlyBudgetSum = 0;
      let yearlyApprovedSum = 0;
      const approvedYearExceeded: Record<number, boolean> = {};
      const approvedYearDelta: Record<number, number> = {};

      // Calculate sums across ALL years (not just visible) for validation
      allYears.forEach((year) => {
        const yearBudget = data.yearlyBudgets[year]?.budget || 0;
        const yearApproved = data.yearlyBudgets[year]?.approvedBudget || 0;
        yearlyBudgetSum += yearBudget;
        yearlyApprovedSum += yearApproved;
        
        // Check if approved year budget exceeds year budget
        approvedYearExceeded[year] = yearApproved > yearBudget + 0.01;
        approvedYearDelta[year] = yearApproved - yearBudget;
      });

      const budgetExceeded = yearlyBudgetSum > totalBudget + 0.01;
      // Approved Total exceeds Budget Total
      const approvedTotalExceeded = totalApproved > totalBudget + 0.01;
      // Sum of approved yearly budgets exceeds approved total
      const approvedYearlySumExceeded = yearlyApprovedSum > totalApproved + 0.01;

      result[serviceType] = {
        totalBudget,
        totalApprovedBudget: totalApproved,
        yearlyBudgetSum,
        yearlyApprovedSum,
        budgetExceeded,
        budgetDelta: yearlyBudgetSum - totalBudget,
        approvedTotalExceeded,
        approvedTotalDelta: totalApproved - totalBudget,
        approvedYearExceeded,
        approvedYearDelta,
        approvedYearlySumExceeded,
        approvedYearlySumDelta: yearlyApprovedSum - totalApproved,
        hasTotalBudget: totalBudget > 0,
        hasTotalApproved: totalApproved > 0,
      };

      result.combined.totalBudget += totalBudget;
      result.combined.totalApprovedBudget += totalApproved;
      result.combined.yearlyBudgetSum += yearlyBudgetSum;
      result.combined.yearlyApprovedSum += yearlyApprovedSum;
    });

    result.combined.budgetExceeded = result.combined.yearlyBudgetSum > result.combined.totalBudget + 0.01;
    result.combined.budgetDelta = result.combined.yearlyBudgetSum - result.combined.totalBudget;
    result.combined.approvedTotalExceeded = result.combined.totalApprovedBudget > result.combined.totalBudget + 0.01;
    result.combined.approvedTotalDelta = result.combined.totalApprovedBudget - result.combined.totalBudget;
    result.combined.approvedYearlySumExceeded = result.combined.yearlyApprovedSum > result.combined.totalApprovedBudget + 0.01;
    result.combined.approvedYearlySumDelta = result.combined.yearlyApprovedSum - result.combined.totalApprovedBudget;
    
    // Combined year exceeded checks for ALL years
    allYears.forEach((year) => {
      const eigenBudget = projectBudgets?.eigenleistung?.yearlyBudgets[year]?.budget || 0;
      const fremdBudget = projectBudgets?.fremdleistung?.yearlyBudgets[year]?.budget || 0;
      const eigenApproved = projectBudgets?.eigenleistung?.yearlyBudgets[year]?.approvedBudget || 0;
      const fremdApproved = projectBudgets?.fremdleistung?.yearlyBudgets[year]?.approvedBudget || 0;
      
      const combinedBudget = eigenBudget + fremdBudget;
      const combinedApproved = eigenApproved + fremdApproved;
      
      result.combined.approvedYearExceeded[year] = combinedApproved > combinedBudget + 0.01;
      result.combined.approvedYearDelta[year] = combinedApproved - combinedBudget;
    });
    
    result.combined.hasTotalBudget = result.combined.totalBudget > 0;
    result.combined.hasTotalApproved = result.combined.totalApprovedBudget > 0;

    return result;
  }, [projectBudgets, allYears]);

  // Helper to render input with conditional tooltip and error styling
  const renderBudgetInput = (
    value: number,
    onChange: (value: number) => void,
    options: {
      disabled?: boolean;
      disabledTooltip?: string;
      hasError?: boolean;
      errorTooltip?: string;
      errorMessages?: string[];
      className?: string;
    }
  ) => {
    const { disabled, disabledTooltip, hasError, errorTooltip, errorMessages, className = "" } = options;
    
    const inputClassName = `w-full ${className} ${hasError ? "border-rose-400 ring-1 ring-rose-300 bg-rose-50" : ""}`;
    
    const input = (
      <ChfInput
        value={value}
        onChange={onChange}
        className={inputClassName}
        disabled={disabled}
      />
    );

    // If disabled with tooltip
    if (disabled && disabledTooltip) {
      return (
        <Tooltip>
          <TooltipTrigger asChild>
            <div className="w-full opacity-50 cursor-not-allowed">
              {input}
            </div>
          </TooltipTrigger>
          <TooltipContent>
            <p>{disabledTooltip}</p>
          </TooltipContent>
        </Tooltip>
      );
    }

    // If has error - show tooltip on hover only, don't interfere with input
    if (hasError && (errorTooltip || (errorMessages && errorMessages.length > 0))) {
      return (
        <Tooltip delayDuration={300}>
          <TooltipTrigger asChild>
            <div className="w-full" onPointerDown={(e) => e.stopPropagation()}>
              {input}
            </div>
          </TooltipTrigger>
          <TooltipContent className="bg-rose-400" onPointerDownOutside={(e) => e.preventDefault()}>
            {errorMessages && errorMessages.length > 0 ? (
              <div className="flex flex-col gap-1">
                {errorMessages.map((msg, idx) => (
                  <p key={idx}>{msg}</p>
                ))}
              </div>
            ) : (
              <p>{errorTooltip}</p>
            )}
          </TooltipContent>
        </Tooltip>
      );
    }

    return input;
  };

  return (
    <div className="space-y-4">
      {/* Project Budget Card */}
      <Card className="glass-effect">
        <CardContent className="pt-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-3">
              <Briefcase className="w-5 h-5 text-blue-600" />
              <h3 className="text-lg font-semibold">{project.name}</h3>
              <Badge variant="outline">{project.internal_id}</Badge>
              <span className="text-sm text-gray-500">
                ({new Date(project.start_date!).getFullYear()} - {new Date(project.end_date!).getFullYear()})
              </span>
            </div>
            <Select value={viewFilter} onValueChange={(value: "all" | "budget" | "approved") => onViewFilterChange(value)}>
              <SelectTrigger className="w-[200px]">
                <SelectValue placeholder="Ansicht wählen" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Alle</SelectItem>
                <SelectItem value="budget">Budget</SelectItem>
                <SelectItem value="approved">Freigegebenes Budget</SelectItem>
              </SelectContent>
            </Select>
          </div>
          
          <div className="relative border rounded-lg overflow-hidden">
            <div className="flex">
              {/* Sticky Left Part */}
              <div 
                className="flex-shrink-0 bg-white z-10 border-r-2 border-gray-300"
                style={{ width: COL_WIDTH_TYPE + (showBudget ? COL_WIDTH_TOTAL : 0) + (showApproved ? COL_WIDTH_TOTAL : 0) }}
              >
                {/* Header Row 1 */}
                <div className="flex bg-slate-100 border-b font-semibold text-sm">
                  <div className="p-3 border-r" style={{ width: COL_WIDTH_TYPE }}>
                    Leistungstyp
                  </div>
                  {showBudget && (
                    <div className="p-3 border-r" style={{ width: COL_WIDTH_TOTAL }}>
                      Budget (Total)
                    </div>
                  )}
                  {showApproved && (
                    <div className="p-3" style={{ width: COL_WIDTH_TOTAL }}>
                      Freigeg. (Total)
                    </div>
                  )}
                </div>
                {/* Header Row 2 - empty for alignment */}
                <div className="flex bg-slate-100 border-b h-8">
                  <div style={{ width: COL_WIDTH_TYPE }} />
                  {showBudget && <div style={{ width: COL_WIDTH_TOTAL }} />}
                  {showApproved && <div style={{ width: COL_WIDTH_TOTAL }} />}
                </div>
                
                {/* Data Rows */}
                {(["eigenleistung", "fremdleistung"] as ServiceType[]).map((serviceType) => {
                  const v = validation[serviceType];
                  return (
                    <div key={serviceType} className="flex border-b">
                      <div className="p-3 border-r flex items-center" style={{ width: COL_WIDTH_TYPE }}>
                        <Badge
                          className={
                            serviceType === "eigenleistung"
                              ? "bg-blue-100 text-blue-800"
                              : "bg-purple-100 text-purple-800"
                          }
                        >
                          {serviceType === "eigenleistung" ? "Eigenleistung" : "Fremdleistung"}
                        </Badge>
                      </div>
                      {showBudget && (
                        <div className="p-2 border-r" style={{ width: COL_WIDTH_TOTAL }}>
                          <ChfInput
                            value={projectBudgets?.[serviceType]?.totalBudget || 0}
                            onChange={(value: number) =>
                              updateBudgetValue(`projectBudgets.${projectId}.${serviceType}.totalBudget`, value)
                            }
                            className="w-full"
                          />
                        </div>
                      )}
                      {showApproved && (
                        <div className="p-2" style={{ width: COL_WIDTH_TOTAL }}>
                          {v.approvedTotalExceeded ? (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <div className="w-full">
                                  <ChfInput
                                    value={projectBudgets?.[serviceType]?.totalApprovedBudget || 0}
                                    onChange={(value: number) =>
                                      updateBudgetValue(`projectBudgets.${projectId}.${serviceType}.totalApprovedBudget`, value)
                                    }
                                    className="w-full border-rose-400 ring-1 ring-rose-300 bg-rose-50"
                                  />
                                </div>
                              </TooltipTrigger>
                              <TooltipContent className="bg-rose-400">
                                <p>Überschreitung: {formatCHF(v.approvedTotalDelta)}</p>
                              </TooltipContent>
                            </Tooltip>
                          ) : (
                            <ChfInput
                              value={projectBudgets?.[serviceType]?.totalApprovedBudget || 0}
                              onChange={(value: number) =>
                                updateBudgetValue(`projectBudgets.${projectId}.${serviceType}.totalApprovedBudget`, value)
                              }
                              className="w-full"
                            />
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
                
                {/* Sum Row */}
                <div className="flex bg-slate-100 font-bold">
                  <div className="p-3 border-r flex items-center" style={{ width: COL_WIDTH_TYPE }}>
                    <Badge variant="secondary">Projekt-Budget</Badge>
                  </div>
                  {showBudget && (
                    <div className="p-2 border-r" style={{ width: COL_WIDTH_TOTAL }}>
                      <ChfInput
                        value={
                          (projectBudgets?.eigenleistung?.totalBudget || 0) +
                          (projectBudgets?.fremdleistung?.totalBudget || 0)
                        }
                        onChange={() => {}}
                        className="w-full font-bold bg-slate-50"
                        disabled
                      />
                    </div>
                  )}
                  {showApproved && (
                    <div className="p-2" style={{ width: COL_WIDTH_TOTAL }}>
                      <ChfInput
                        value={
                          (projectBudgets?.eigenleistung?.totalApprovedBudget || 0) +
                          (projectBudgets?.fremdleistung?.totalApprovedBudget || 0)
                        }
                        onChange={() => {}}
                        className="w-full font-bold bg-slate-50"
                        disabled
                      />
                    </div>
                  )}
                </div>
              </div>
              
              {/* Scrollable Right Part */}
              <div 
                ref={scrollRef}
                className="flex-1 overflow-x-auto"
                onScroll={onScroll}
              >
                <div style={{ minWidth: years.length * yearColWidth }}>
                  {/* Header Row 1 - Years */}
                  <div className="flex bg-slate-100 border-b font-semibold text-sm">
                    {years.map((year) => (
                      <div 
                        key={`year-${year}`} 
                        className="text-center p-3 border-l"
                        style={{ width: yearColWidth }}
                      >
                        {year}
                      </div>
                    ))}
                  </div>
                  {/* Header Row 2 - Budget/Freigeg */}
                  <div className="flex bg-slate-100 border-b text-xs h-8">
                    {years.map((year) => (
                      <div key={`subheader-${year}`} className="flex border-l" style={{ width: yearColWidth }}>
                        {showBudget && <div className={`p-2 text-center ${viewFilter === "all" ? "flex-1" : "w-full"}`}>Budget</div>}
                        {showBudget && showApproved && <div className="border-l" />}
                        {showApproved && <div className={`p-2 text-center ${viewFilter === "all" ? "flex-1" : "w-full"}`}>Freigeg.</div>}
                      </div>
                    ))}
                  </div>
                  
                  {/* Data Rows */}
                  {(["eigenleistung", "fremdleistung"] as ServiceType[]).map((serviceType) => {
                    const v = validation[serviceType];
                    const isTotalBudgetMissing = !v.hasTotalBudget;
                    
                    return (
                      <div key={serviceType} className="flex border-b">
                        {years.map((year) => {
                          const isYearOutOfRange = !isProjectYearEditable(project, year);
                          const isBudgetDisabled = isTotalBudgetMissing || isYearOutOfRange;
                          const isApprovedDisabled = isTotalBudgetMissing || isYearOutOfRange;
                          const approvedYearExceeded = v.approvedYearExceeded[year] || false;
                          const approvedYearDelta = v.approvedYearDelta[year] || 0;
                          // Check both: year vs year budget AND sum vs approved total
                          const hasApprovedError = approvedYearExceeded || v.approvedYearlySumExceeded;
                          
                          const getBudgetDisabledTooltip = () => {
                            if (isYearOutOfRange) return "Jahr liegt ausserhalb der Projektlaufzeit";
                            if (isTotalBudgetMissing) return "Bitte zuerst Budget (Total) ausfüllen";
                            return undefined;
                          };
                          
                          const getApprovedDisabledTooltip = () => {
                            if (isYearOutOfRange) return "Jahr liegt ausserhalb der Projektlaufzeit";
                            if (isTotalBudgetMissing) return "Bitte zuerst Budget (Total) ausfüllen";
                            return undefined;
                          };
                          
                          // Build tooltip messages as array for line breaks
                          const getApprovedErrorMessages = (): string[] => {
                            const messages: string[] = [];
                            if (approvedYearExceeded) {
                              messages.push(`Jahr überschreitet Jahresbudget: ${formatCHF(approvedYearDelta)}`);
                            }
                            if (v.approvedYearlySumExceeded) {
                              messages.push(`Summe überschreitet Freigeg. (Total): ${formatCHF(v.approvedYearlySumDelta)}`);
                            }
                            return messages;
                          };
                          
                          return (
                            <div key={`data-${year}`} className="flex border-l" style={{ width: yearColWidth }}>
                              {showBudget && (
                                <div className={`p-2 ${viewFilter === "all" ? "flex-1" : "w-full"}`}>
                                  {renderBudgetInput(
                                    projectBudgets?.[serviceType]?.yearlyBudgets[year]?.budget || 0,
                                    (value: number) =>
                                      updateBudgetValue(`projectBudgets.${projectId}.${serviceType}.yearlyBudgets.${year}.budget`, value),
                                    {
                                      disabled: isBudgetDisabled,
                                      disabledTooltip: getBudgetDisabledTooltip(),
                                      hasError: !isBudgetDisabled && v.budgetExceeded,
                                      errorTooltip: `Überschreitung: ${formatCHF(v.budgetDelta)}`,
                                    }
                                  )}
                                </div>
                              )}
                              {showBudget && showApproved && <div className="border-l" />}
                              {showApproved && (
                                <div className={`p-2 ${viewFilter === "all" ? "flex-1" : "w-full"}`}>
                                  {renderBudgetInput(
                                    projectBudgets?.[serviceType]?.yearlyBudgets[year]?.approvedBudget || 0,
                                    (value: number) =>
                                      updateBudgetValue(`projectBudgets.${projectId}.${serviceType}.yearlyBudgets.${year}.approvedBudget`, value),
                                    {
                                      disabled: isApprovedDisabled,
                                      disabledTooltip: getApprovedDisabledTooltip(),
                                      hasError: !isApprovedDisabled && hasApprovedError,
                                      errorMessages: getApprovedErrorMessages(),
                                    }
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                  
                  {/* Sum Row */}
                  <div className="flex bg-slate-100 font-bold">
                    {years.map((year) => {
                      const v = validation.combined;
                      const approvedYearExceeded = v.approvedYearExceeded[year] || false;
                      const approvedYearDelta = v.approvedYearDelta[year] || 0;
                      // Check both: year vs year budget AND sum vs approved total
                      const hasApprovedError = approvedYearExceeded || v.approvedYearlySumExceeded;
                      
                      // Build tooltip messages as array for line breaks
                      const getApprovedErrorMessages = (): string[] => {
                        const messages: string[] = [];
                        if (approvedYearExceeded) {
                          messages.push(`Jahr überschreitet Jahresbudget: ${formatCHF(approvedYearDelta)}`);
                        }
                        if (v.approvedYearlySumExceeded) {
                          messages.push(`Summe überschreitet Freigeg. (Total): ${formatCHF(v.approvedYearlySumDelta)}`);
                        }
                        return messages;
                      };
                      
                      return (
                        <div key={`sum-${year}`} className="flex border-l" style={{ width: yearColWidth }}>
                          {showBudget && (
                            <div className={`p-2 ${viewFilter === "all" ? "flex-1" : "w-full"}`}>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <div className="w-full">
                                    <ChfInput
                                      value={
                                        (projectBudgets?.eigenleistung?.yearlyBudgets[year]?.budget || 0) +
                                        (projectBudgets?.fremdleistung?.yearlyBudgets[year]?.budget || 0)
                                      }
                                      onChange={() => {}}
                                      className={`w-full font-bold bg-slate-50 ${v.budgetExceeded ? "border-rose-400 ring-1 ring-rose-300 bg-rose-50" : ""}`}
                                      disabled
                                    />
                                  </div>
                                </TooltipTrigger>
                                {v.budgetExceeded && (
                                  <TooltipContent className="bg-rose-400">
                                    <p>Überschreitung: {formatCHF(v.budgetDelta)}</p>
                                  </TooltipContent>
                                )}
                              </Tooltip>
                            </div>
                          )}
                          {showBudget && showApproved && <div className="border-l" />}
                          {showApproved && (
                            <div className={`p-2 ${viewFilter === "all" ? "flex-1" : "w-full"}`}>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <div className="w-full">
                                    <ChfInput
                                      value={
                                        (projectBudgets?.eigenleistung?.yearlyBudgets[year]?.approvedBudget || 0) +
                                        (projectBudgets?.fremdleistung?.yearlyBudgets[year]?.approvedBudget || 0)
                                      }
                                      onChange={() => {}}
                                      className={`w-full font-bold bg-slate-50 ${hasApprovedError ? "border-rose-400 ring-1 ring-rose-300 bg-rose-50" : ""}`}
                                      disabled
                                    />
                                  </div>
                                </TooltipTrigger>
                                {hasApprovedError && (
                                  <TooltipContent className="bg-rose-400">
                                    <div className="flex flex-col gap-1">
                                      {getApprovedErrorMessages().map((msg, idx) => (
                                        <p key={idx}>{msg}</p>
                                      ))}
                                    </div>
                                  </TooltipContent>
                                )}
                              </Tooltip>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

    </div>
  );
}
