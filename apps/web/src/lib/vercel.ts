import "server-only";
export type VercelDeployment={uid:string;name:string;url?:string;state?:string;createdAt?:number;meta?:{githubCommitSha?:string;githubCommitMessage?:string;githubCommitRef?:string}};
export async function getVercelDeployments(token:string,limit=10){
 const response=await fetch(`https://api.vercel.com/v6/deployments?limit=${Math.min(Math.max(limit,1),20)}`,{headers:{Authorization:`Bearer ${token}`},cache:"no-store"});
 if(!response.ok)throw new Error("Vercel deployments request failed.");
 const body=await response.json();return (body.deployments??[]) as VercelDeployment[];
}
