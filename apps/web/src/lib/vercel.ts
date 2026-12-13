import "server-only";
export type VercelDeployment={uid:string;name:string;url?:string;state?:string;createdAt?:number;meta?:{githubCommitSha?:string;githubCommitMessage?:string;githubCommitRef?:string}};
export async function getVercelDeployments(token:string,limit=10){
 const response=await fetch(`https://api.vercel.com/v6/deployments?limit=${Math.min(Math.max(limit,1),20)}`,{headers:{Authorization:`Bearer ${token}`},cache:"no-store"});
 if(!response.ok)throw new Error("Vercel deployments request failed.");
 const body=await response.json();return (body.deployments??[]) as VercelDeployment[];
}

export async function getVercelDeploymentEvents(token:string,deploymentId:string){
 const response=await fetch("https://api.vercel.com/v2/deployments/"+encodeURIComponent(deploymentId)+"/events?limit=100",{headers:{Authorization:"Bearer "+token},cache:"no-store"});
 if(!response.ok)throw new Error("Vercel deployment events request failed.");
 const body=await response.json();return (Array.isArray(body)?body:(body.events??[])) as Array<{type?:string;text?:string;created?:number;date?:number;payload?:unknown;level?:string}>;
}
