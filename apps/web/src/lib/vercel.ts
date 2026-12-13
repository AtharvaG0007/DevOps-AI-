import "server-only";
export type VercelDeployment={uid:string;name:string;url?:string;state?:string;createdAt?:number;meta?:{githubCommitSha?:string;githubCommitMessage?:string;githubCommitRef?:string}};
function withTeam(url:string,teamId?:string){if(!teamId)return url;const join=url.includes("?")?"&":"?";return url+join+"teamId="+encodeURIComponent(teamId);}
export async function getVercelDeployments(token:string,limit=10,teamId?:string){
 const url=withTeam("https://api.vercel.com/v6/deployments?limit="+Math.min(Math.max(limit,1),20),teamId);
 const response=await fetch(url,{headers:{Authorization:"Bearer "+token},cache:"no-store"});
 if(!response.ok)throw new Error("Vercel deployments request failed.");
 const body=await response.json();return (body.deployments??[]) as VercelDeployment[];
}
export async function getVercelDeploymentEvents(token:string,deploymentId:string,teamId?:string){
 const url=withTeam("https://api.vercel.com/v2/deployments/"+encodeURIComponent(deploymentId)+"/events?limit=100",teamId);
 const response=await fetch(url,{headers:{Authorization:"Bearer "+token},cache:"no-store"});
 if(!response.ok)throw new Error("Vercel deployment events request failed.");
 const body=await response.json();return (Array.isArray(body)?body:(body.events??[])) as Array<{type?:string;text?:string;created?:number;date?:number;payload?:unknown;level?:string}>;
}
