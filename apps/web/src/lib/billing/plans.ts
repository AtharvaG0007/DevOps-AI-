export const PLAN_CATALOG={
 free:{name:"Free",priceInr:0,monthlyInvestigations:10,projects:1,seats:1},
 developer:{name:"Developer",priceInr:999,monthlyInvestigations:100,projects:5,seats:1},
 team:{name:"Team",priceInr:2999,monthlyInvestigations:500,projects:25,seats:5},
 agency:{name:"Agency",priceInr:6999,monthlyInvestigations:2000,projects:100,seats:15}
} as const;
export type PlanKey=keyof typeof PLAN_CATALOG;
export function getPlan(key:string){return PLAN_CATALOG[key as PlanKey]??PLAN_CATALOG.free;}
