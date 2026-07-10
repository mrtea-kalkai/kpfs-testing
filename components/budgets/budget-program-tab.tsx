"use client";

import { useRef, useEffect, useState, useMemo } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PieChart, TrendingUp } from "lucide-react";
import { ChfInput } from "@/components/ui/chf-input";
import { ServiceType } from "@/lib/types";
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

interface BudgetProgramTabProps {
  programName: string;
  years: number[];
  allYears: number[]; // All years of the program (unfiltered) for validation
  budgetData: BudgetDataState;
  updateBudgetValue: (path: string, value: number) => void;
  updateCombinedBudgetValue: (basePath: string, field: string, value: number) => void;
  viewFilter: "all" | "budget" | "approved";
  onViewFilterChange: (filter: "all" | "budget" | "approved") => void;
  filteredProjectIds: string[];
}

// Column widths for consistent alignment
const COL_WIDTH_TYPE = 150;
const COL_WIDTH_TOTAL = 170;
const COL_WIDTH_YEAR = 180;

export default function BudgetProgramTab({
  programName,
  years,
  allYears,
  budgetData,
  updateBudgetValue,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  updateCombinedBudgetValue: _updateCombinedBudgetValue,
  viewFilter,
  onViewFilterChange,
  filteredProjectIds,
}: BudgetProgramTabProps) {
  const scrollRef1 = useRef<HTMLDivElement>(null);
  const scrollRef2 = useRef<HTMLDivElement>(null);
  const [scrollLeft, setScrollLeft] = useState(0);

  // Synchronized scrolling via shared state
  useEffect(() => {
    const el1 = scrollRef1.current;
    const el2 = scrollRef2.current;
    
    if (el1) el1.scrollLeft = scrollLeft;
    if (el2) el2.scrollLeft = scrollLeft;
  }, [scrollLeft]);

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    setScrollLeft(e.currentTarget.scrollLeft);
  };

  // Calculate deltas between program budget and project budgets
  // Use allYears to calculate deltas for ALL years, not just visible ones
  const calculateProgramProjectDelta = useMemo(() => {
    // Sum of all filtered project budgets
    const projectSums = {
      eigenleistung: {
        totalBudget: 0,
        totalApprovedBudget: 0,
        yearlyBudgets: {} as Record<number, { budget: number; approvedBudget: number }>,
      },
      fremdleistung: {
        totalBudget: 0,
        totalApprovedBudget: 0,
        yearlyBudgets: {} as Record<number, { budget: number; approvedBudget: number }>,
      },
    };

    // Initialize yearly budgets for ALL years (not just visible)
    allYears.forEach((year) => {
      projectSums.eigenleistung.yearlyBudgets[year] = { budget: 0, approvedBudget: 0 };
      projectSums.fremdleistung.yearlyBudgets[year] = { budget: 0, approvedBudget: 0 };
    });

    // Sum up all filtered project budgets
    filteredProjectIds.forEach((projectId) => {
      const projectBudget = budgetData.projectBudgets[projectId];
      if (!projectBudget) return;

      (["eigenleistung", "fremdleistung"] as ServiceType[]).forEach((serviceType) => {
        const serviceBudget = projectBudget[serviceType];
        if (!serviceBudget) return;

        projectSums[serviceType].totalBudget += serviceBudget.totalBudget || 0;
        projectSums[serviceType].totalApprovedBudget += serviceBudget.totalApprovedBudget || 0;

        allYears.forEach((year) => {
          projectSums[serviceType].yearlyBudgets[year].budget += 
            serviceBudget.yearlyBudgets[year]?.budget || 0;
          projectSums[serviceType].yearlyBudgets[year].approvedBudget += 
            serviceBudget.yearlyBudgets[year]?.approvedBudget || 0;
        });
      });
    });

    return projectSums;
  }, [budgetData, filteredProjectIds, allYears]);

  const getDeltaColor = (value: number) => {
    if (value < -0.01) return "text-red-600";
    return "text-green-600";
  };

  const formatCHF = (value: number) => {
    return `CHF ${value.toLocaleString("de-CH")}`;
  };

  // Validation logic for budgets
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

    (["eigenleistung", "fremdleistung"] as ServiceType[]).forEach((serviceType) => {
      const data = budgetData.programBudgets[serviceType];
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
      const eigenBudget = budgetData.programBudgets.eigenleistung?.yearlyBudgets[year]?.budget || 0;
      const fremdBudget = budgetData.programBudgets.fremdleistung?.yearlyBudgets[year]?.budget || 0;
      const eigenApproved = budgetData.programBudgets.eigenleistung?.yearlyBudgets[year]?.approvedBudget || 0;
      const fremdApproved = budgetData.programBudgets.fremdleistung?.yearlyBudgets[year]?.approvedBudget || 0;
      
      const combinedBudget = eigenBudget + fremdBudget;
      const combinedApproved = eigenApproved + fremdApproved;
      
      result.combined.approvedYearExceeded[year] = combinedApproved > combinedBudget + 0.01;
      result.combined.approvedYearDelta[year] = combinedApproved - combinedBudget;
    });
    
    result.combined.hasTotalBudget = result.combined.totalBudget > 0;
    result.combined.hasTotalApproved = result.combined.totalApprovedBudget > 0;

    return result;
  }, [budgetData, allYears]);

  // Determine which columns to show based on filter
  const showBudget = viewFilter === "all" || viewFilter === "budget";
  const showApproved = viewFilter === "all" || viewFilter === "approved";
  
  // Year column width stays constant
  const yearColWidth = COL_WIDTH_YEAR * 2;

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
    <TooltipProvider>
      <div className="space-y-6">
        {/* Programm-Budget Card */}
        <Card className="glass-effect">
          <CardContent className="pt-6">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <PieChart className="w-5 h-5 text-blue-600" />
                <h3 className="text-lg font-semibold">Programm-Budget: {programName}</h3>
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
              {/* Fixed columns container */}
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
                              value={budgetData.programBudgets[serviceType]?.totalBudget || 0}
                              onChange={(value: number) =>
                                updateBudgetValue(`programBudgets.${serviceType}.totalBudget`, value)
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
                                      value={budgetData.programBudgets[serviceType]?.totalApprovedBudget || 0}
                                      onChange={(value: number) =>
                                        updateBudgetValue(`programBudgets.${serviceType}.totalApprovedBudget`, value)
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
                                value={budgetData.programBudgets[serviceType]?.totalApprovedBudget || 0}
                                onChange={(value: number) =>
                                  updateBudgetValue(`programBudgets.${serviceType}.totalApprovedBudget`, value)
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
                      <Badge variant="secondary">Programm-Budget</Badge>
                    </div>
                    {showBudget && (
                      <div className="p-2 border-r" style={{ width: COL_WIDTH_TOTAL }}>
                        <ChfInput
                          value={
                            (budgetData.programBudgets.eigenleistung?.totalBudget || 0) +
                            (budgetData.programBudgets.fremdleistung?.totalBudget || 0)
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
                            (budgetData.programBudgets.eigenleistung?.totalApprovedBudget || 0) +
                            (budgetData.programBudgets.fremdleistung?.totalApprovedBudget || 0)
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
                  ref={scrollRef1}
                  className="flex-1 overflow-x-auto"
                  onScroll={handleScroll}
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
                      const isBudgetDisabled = !v.hasTotalBudget;
                      const isApprovedDisabled = !v.hasTotalBudget;
                      
                      return (
                        <div key={serviceType} className="flex border-b">
                          {years.map((year) => {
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
                              <div key={`data-${year}`} className="flex border-l" style={{ width: yearColWidth }}>
                                {showBudget && (
                                  <div className={`p-2 ${viewFilter === "all" ? "flex-1" : "w-full"}`}>
                                    {renderBudgetInput(
                                      budgetData.programBudgets[serviceType]?.yearlyBudgets[year]?.budget || 0,
                                      (value: number) =>
                                        updateBudgetValue(`programBudgets.${serviceType}.yearlyBudgets.${year}.budget`, value),
                                      {
                                        disabled: isBudgetDisabled,
                                        disabledTooltip: "Bitte zuerst Budget (Total) ausfüllen",
                                        hasError: v.budgetExceeded,
                                        errorTooltip: `Überschreitung: ${formatCHF(v.budgetDelta)}`,
                                      }
                                    )}
                                  </div>
                                )}
                                {showBudget && showApproved && <div className="border-l" />}
                                {showApproved && (
                                  <div className={`p-2 ${viewFilter === "all" ? "flex-1" : "w-full"}`}>
                                    {renderBudgetInput(
                                      budgetData.programBudgets[serviceType]?.yearlyBudgets[year]?.approvedBudget || 0,
                                      (value: number) =>
                                        updateBudgetValue(`programBudgets.${serviceType}.yearlyBudgets.${year}.approvedBudget`, value),
                                      {
                                        disabled: isApprovedDisabled,
                                        disabledTooltip: "Bitte zuerst Budget (Total) ausfüllen",
                                        hasError: hasApprovedError,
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
                                          (budgetData.programBudgets.eigenleistung?.yearlyBudgets[year]?.budget || 0) +
                                          (budgetData.programBudgets.fremdleistung?.yearlyBudgets[year]?.budget || 0)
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
                                          (budgetData.programBudgets.eigenleistung?.yearlyBudgets[year]?.approvedBudget || 0) +
                                          (budgetData.programBudgets.fremdleistung?.yearlyBudgets[year]?.approvedBudget || 0)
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

        {/* Budget Delta Card */}
        <Card className="bg-gray-100 border-gray-300">
          <CardContent className="pt-6">
            <div className="flex items-center gap-2 mb-4">
              <TrendingUp className="w-5 h-5 text-orange-600" />
              <h3 className="text-lg font-semibold">Budget Delta</h3>
            </div>
            <p className="text-sm text-gray-500 mb-4">
              Differenz zwischen Programmbudget und den gesetzten Projektbudgets.
            </p>
            
            <div className="relative border rounded-lg overflow-hidden border-gray-300">
              {/* Fixed columns container */}
              <div className="flex">
                {/* Sticky Left Part - with Δ Total and Δ Freigegeben (Total) */}
                <div 
                  className="flex-shrink-0 bg-gray-100 z-10 border-r-2 border-gray-400"
                  style={{ width: COL_WIDTH_TYPE + (showBudget ? COL_WIDTH_TOTAL : 0) + (showApproved ? COL_WIDTH_TOTAL : 0) }}
                >
                  {/* Header Row 1 */}
                  <div className="flex bg-gray-200 border-b font-semibold text-sm">
                    <div className="p-3 border-r border-gray-300" style={{ width: COL_WIDTH_TYPE }}>
                      Leistungstyp
                    </div>
                    {showBudget && (
                      <div className="p-3 border-r border-gray-300" style={{ width: COL_WIDTH_TOTAL }}>
                        Δ Total
                      </div>
                    )}
                    {showApproved && (
                      <div className="p-3" style={{ width: COL_WIDTH_TOTAL }}>
                        Δ Freigegeben (Total)
                      </div>
                    )}
                  </div>
                  {/* Header Row 2 - empty for alignment with scrollable part */}
                  <div className="flex bg-gray-200 border-b h-8">
                    <div style={{ width: COL_WIDTH_TYPE }} />
                    {showBudget && <div style={{ width: COL_WIDTH_TOTAL }} />}
                    {showApproved && <div style={{ width: COL_WIDTH_TOTAL }} />}
                  </div>
                  
                  {/* Data Rows */}
                  {(["eigenleistung", "fremdleistung"] as ServiceType[]).map((serviceType) => {
                    const programTotalBudget = budgetData.programBudgets[serviceType]?.totalBudget || 0;
                    const programTotalApproved = budgetData.programBudgets[serviceType]?.totalApprovedBudget || 0;
                    const projectTotalBudget = calculateProgramProjectDelta[serviceType].totalBudget;
                    const projectTotalApproved = calculateProgramProjectDelta[serviceType].totalApprovedBudget;
                    
                    const deltaTotalBudget = programTotalBudget - projectTotalBudget;
                    const deltaTotalApproved = programTotalApproved - projectTotalApproved;
                    
                    return (
                      <div key={serviceType} className="flex border-b border-gray-300">
                        <div className="p-3 border-r border-gray-300 flex items-center" style={{ width: COL_WIDTH_TYPE }}>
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
                          <div className="p-3 border-r border-gray-300 flex items-center" style={{ width: COL_WIDTH_TOTAL }}>
                            <span className={`font-medium ${getDeltaColor(deltaTotalBudget)}`}>
                              {formatCHF(deltaTotalBudget)}
                            </span>
                          </div>
                        )}
                        {showApproved && (
                          <div className="p-3 flex items-center" style={{ width: COL_WIDTH_TOTAL }}>
                            <span className={`font-medium ${getDeltaColor(deltaTotalApproved)}`}>
                              {formatCHF(deltaTotalApproved)}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                  
                  {/* Sum Row */}
                  <div className="flex bg-gray-200 font-bold">
                    <div className="p-3 border-r border-gray-300 flex items-center" style={{ width: COL_WIDTH_TYPE }}>
                      <Badge variant="secondary">Gesamt</Badge>
                    </div>
                    {showBudget && (
                      <div className="p-3 border-r border-gray-300 flex items-center" style={{ width: COL_WIDTH_TOTAL }}>
                        {(() => {
                          const programBudgetSum =
                            (budgetData.programBudgets.eigenleistung?.totalBudget || 0) +
                            (budgetData.programBudgets.fremdleistung?.totalBudget || 0);
                          const projectBudgetSum =
                            calculateProgramProjectDelta.eigenleistung.totalBudget +
                            calculateProgramProjectDelta.fremdleistung.totalBudget;
                          const totalDelta = programBudgetSum - projectBudgetSum;
                          return (
                            <span className={`font-bold ${getDeltaColor(totalDelta)}`}>
                              {formatCHF(totalDelta)}
                            </span>
                          );
                        })()}
                      </div>
                    )}
                    {showApproved && (
                      <div className="p-3 flex items-center" style={{ width: COL_WIDTH_TOTAL }}>
                        {(() => {
                          const programApprovedSum =
                            (budgetData.programBudgets.eigenleistung?.totalApprovedBudget || 0) +
                            (budgetData.programBudgets.fremdleistung?.totalApprovedBudget || 0);
                          const projectApprovedSum =
                            calculateProgramProjectDelta.eigenleistung.totalApprovedBudget +
                            calculateProgramProjectDelta.fremdleistung.totalApprovedBudget;
                          const totalDelta = programApprovedSum - projectApprovedSum;
                          return (
                            <span className={`font-bold ${getDeltaColor(totalDelta)}`}>
                              {formatCHF(totalDelta)}
                            </span>
                          );
                        })()}
                      </div>
                    )}
                  </div>
                </div>
                
                {/* Scrollable Right Part - Years with Budget and Freigegeben */}
                <div 
                  ref={scrollRef2}
                  className="flex-1 overflow-x-auto"
                  onScroll={handleScroll}
                >
                  <div style={{ minWidth: years.length * yearColWidth }}>
                    {/* Header Row 1 - Years */}
                    <div className="flex bg-gray-200 border-b font-semibold text-sm">
                      {years.map((year) => (
                        <div 
                          key={`delta-year-${year}`} 
                          className="text-center p-3 border-l border-gray-300"
                          style={{ width: yearColWidth }}
                        >
                          Δ {year}
                        </div>
                      ))}
                    </div>
                    {/* Header Row 2 - Budget/Freigeg subheaders */}
                    <div className="flex bg-gray-200 border-b text-xs">
                      {years.map((year) => (
                        <div key={`delta-subheader-${year}`} className="flex border-l border-gray-300" style={{ width: yearColWidth }}>
                          {showBudget && <div className={`p-2 text-center ${viewFilter === "all" ? "flex-1" : "w-full"}`}>Budget</div>}
                          {showBudget && showApproved && <div className="border-l border-gray-300" />}
                          {showApproved && <div className={`p-2 text-center ${viewFilter === "all" ? "flex-1" : "w-full"}`}>Freigeg.</div>}
                        </div>
                      ))}
                    </div>
                    
                    {/* Data Rows */}
                    {(["eigenleistung", "fremdleistung"] as ServiceType[]).map((serviceType) => (
                      <div key={serviceType} className="flex border-b border-gray-300">
                        {years.map((year) => {
                          const programYearBudget = budgetData.programBudgets[serviceType]?.yearlyBudgets[year]?.budget || 0;
                          const programYearApproved = budgetData.programBudgets[serviceType]?.yearlyBudgets[year]?.approvedBudget || 0;
                          const projectYearBudget = calculateProgramProjectDelta[serviceType].yearlyBudgets[year]?.budget || 0;
                          const projectYearApproved = calculateProgramProjectDelta[serviceType].yearlyBudgets[year]?.approvedBudget || 0;
                          
                          const yearDeltaBudget = programYearBudget - projectYearBudget;
                          const yearDeltaApproved = programYearApproved - projectYearApproved;
                          
                          return (
                            <div 
                              key={`delta-${year}`} 
                              className="flex border-l border-gray-300"
                              style={{ width: yearColWidth }}
                            >
                              {showBudget && (
                                <div className={`p-3 text-center ${viewFilter === "all" ? "flex-1" : "w-full"} flex items-center justify-center`}>
                                  <span className={`font-medium ${getDeltaColor(yearDeltaBudget)}`}>
                                    {formatCHF(yearDeltaBudget)}
                                  </span>
                                </div>
                              )}
                              {showBudget && showApproved && <div className="border-l border-gray-300" />}
                              {showApproved && (
                                <div className={`p-3 text-center ${viewFilter === "all" ? "flex-1" : "w-full"} flex items-center justify-center`}>
                                  <span className={`font-medium ${getDeltaColor(yearDeltaApproved)}`}>
                                    {formatCHF(yearDeltaApproved)}
                                  </span>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ))}
                    
                    {/* Sum Row */}
                    <div className="flex bg-gray-200 font-bold">
                      {years.map((year) => {
                        const programYearBudgetSum =
                          (budgetData.programBudgets.eigenleistung?.yearlyBudgets[year]?.budget || 0) +
                          (budgetData.programBudgets.fremdleistung?.yearlyBudgets[year]?.budget || 0);
                        const programYearApprovedSum =
                          (budgetData.programBudgets.eigenleistung?.yearlyBudgets[year]?.approvedBudget || 0) +
                          (budgetData.programBudgets.fremdleistung?.yearlyBudgets[year]?.approvedBudget || 0);
                        const projectYearBudgetSum =
                          (calculateProgramProjectDelta.eigenleistung.yearlyBudgets[year]?.budget || 0) +
                          (calculateProgramProjectDelta.fremdleistung.yearlyBudgets[year]?.budget || 0);
                        const projectYearApprovedSum =
                          (calculateProgramProjectDelta.eigenleistung.yearlyBudgets[year]?.approvedBudget || 0) +
                          (calculateProgramProjectDelta.fremdleistung.yearlyBudgets[year]?.approvedBudget || 0);
                        
                        const yearDeltaBudget = programYearBudgetSum - projectYearBudgetSum;
                        const yearDeltaApproved = programYearApprovedSum - projectYearApprovedSum;
                        
                        return (
                          <div 
                            key={`sum-delta-${year}`} 
                            className="flex border-l border-gray-300"
                            style={{ width: yearColWidth }}
                          >
                            {showBudget && (
                              <div className={`p-3 text-center ${viewFilter === "all" ? "flex-1" : "w-full"} flex items-center justify-center`}>
                                <span className={`font-bold ${getDeltaColor(yearDeltaBudget)}`}>
                                  {formatCHF(yearDeltaBudget)}
                                </span>
                              </div>
                            )}
                            {showBudget && showApproved && <div className="border-l border-gray-300" />}
                            {showApproved && (
                              <div className={`p-3 text-center ${viewFilter === "all" ? "flex-1" : "w-full"} flex items-center justify-center`}>
                                <span className={`font-bold ${getDeltaColor(yearDeltaApproved)}`}>
                                  {formatCHF(yearDeltaApproved)}
                                </span>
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

            {/* Legend - hidden */}
          </CardContent>
        </Card>
      </div>
    </TooltipProvider>
  );
}
