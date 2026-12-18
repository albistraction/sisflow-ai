import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, Team } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FolderSimpleIcon, PlusIcon, UserPlusIcon, UsersIcon } from "@phosphor-icons/react";

export default function Teams() {
  const qc=useQueryClient(); const [open,setOpen]=useState(false); const [selected,setSelected]=useState<Team>();
  const [name,setName]=useState(""),[color,setColor]=useState("#2563EB"),[wip,setWip]=useState("5");
  const [projectId,setProjectId]=useState(""),[projectRole,setProjectRole]=useState("CONTRIBUTOR"),[userId,setUserId]=useState(""),[memberRole,setMemberRole]=useState("DEVELOPER");
  const {data:teams=[]}=useQuery({queryKey:["teams"],queryFn:api.listTeams});
  const {data:projects=[]}=useQuery({queryKey:["projects"],queryFn:api.listProjects});
  const {data:users=[]}=useQuery({queryKey:["admin-users"],queryFn:api.listUsers,retry:false});
  const {data:members=[]}=useQuery({queryKey:["team-members",selected?.id],queryFn:()=>api.listTeamMembers(selected!.id),enabled:!!selected});
  const {data:linked=[]}=useQuery({queryKey:["team-projects",selected?.id],queryFn:()=>api.listTeamProjects(selected!.id),enabled:!!selected});
  const create=useMutation({mutationFn:()=>api.createTeam({name,color,defaultWipLimit:Number(wip)||undefined}),onSuccess:()=>{qc.invalidateQueries({queryKey:["teams"]});setOpen(false);setName("")}});
  const addProject=useMutation({mutationFn:()=>api.attachTeamProject(selected!.id,projectId,projectRole),onSuccess:()=>{qc.invalidateQueries({queryKey:["team-projects"]});setProjectId("")}});
  const addMember=useMutation({mutationFn:()=>api.setTeamMember(selected!.id,{userId,role:memberRole}),onSuccess:()=>{qc.invalidateQueries({queryKey:["team-members"]});setUserId("")}});
  return <div className="mx-auto max-w-5xl space-y-5">
    <div className="flex items-end justify-between"><div><h1 className="text-2xl font-semibold">Times</h1><p className="text-sm text-muted-foreground">Pessoas, capacidade e participação em vários projetos.</p></div>
      <Dialog open={open} onOpenChange={setOpen}><DialogTrigger asChild><Button><PlusIcon className="mr-2 h-4 w-4"/>Novo time</Button></DialogTrigger><DialogContent><DialogHeader><DialogTitle>Criar time</DialogTitle></DialogHeader><div className="space-y-3"><div><Label>Nome</Label><Input value={name} onChange={e=>setName(e.target.value)}/></div><div className="grid grid-cols-2 gap-3"><div><Label>Cor</Label><Input type="color" value={color} onChange={e=>setColor(e.target.value)}/></div><div><Label>WIP padrão</Label><Input type="number" min="1" value={wip} onChange={e=>setWip(e.target.value)}/></div></div><Button className="w-full" disabled={!name.trim()||create.isPending} onClick={()=>create.mutate()}>Criar time</Button></div></DialogContent></Dialog>
    </div>
    <div className="grid gap-3 md:grid-cols-2">{teams.map(t=><button key={t.id} onClick={()=>setSelected(t)} className="rounded-lg border bg-card p-5 text-left transition hover:shadow-md" style={{borderTopColor:t.color,borderTopWidth:4}}><div className="flex items-center gap-3"><div className="grid h-10 w-10 place-items-center rounded-lg" style={{backgroundColor:`${t.color}18`,color:t.color}}><UsersIcon className="h-5 w-5"/></div><div><h2 className="font-semibold">{t.name}</h2><p className="text-xs text-muted-foreground">/{t.slug} · WIP {t.defaultWipLimit||"por coluna"}</p></div></div>{t.description&&<p className="mt-3 text-sm text-muted-foreground">{t.description}</p>}</button>)}</div>
    <Dialog open={!!selected} onOpenChange={v=>!v&&setSelected(undefined)}><DialogContent className="max-w-3xl"><DialogHeader><DialogTitle>{selected?.name}</DialogTitle></DialogHeader><div className="grid gap-5 md:grid-cols-2">
      <section className="space-y-3"><h3 className="flex items-center font-medium"><UserPlusIcon className="mr-2 h-4 w-4"/>Pessoas</h3><div className="space-y-2">{members.map((m:any)=><div key={m.id} className="flex justify-between rounded-lg border p-2 text-sm"><span>{m.name}<small className="ml-2 text-muted-foreground">{m.email}</small></span><b>{m.role}</b></div>)}</div>{users.length>0&&<div className="grid grid-cols-[1fr_130px_auto] gap-2"><Select value={userId} onValueChange={setUserId}><SelectTrigger><SelectValue placeholder="Adicionar pessoa"/></SelectTrigger><SelectContent>{users.filter((u:any)=>!members.some((m:any)=>m.id===u.id)).map((u:any)=><SelectItem key={u.id} value={u.id}>{u.name||u.email}</SelectItem>)}</SelectContent></Select><Role value={memberRole} set={setMemberRole} values={["LEAD","MAINTAINER","DEVELOPER","SUPPORT","MEMBER"]}/><Button disabled={!userId} onClick={()=>addMember.mutate()}>Adicionar</Button></div>}</section>
      <section className="space-y-3"><h3 className="flex items-center font-medium"><FolderSimpleIcon className="mr-2 h-4 w-4"/>Projetos</h3><div className="space-y-2">{linked.map((p:any)=><div key={p.id} className="flex justify-between rounded-lg border p-2 text-sm"><span><b>{p.project_key}</b> · {p.name}</span><b>{p.role}</b></div>)}</div><div className="grid grid-cols-[1fr_130px_auto] gap-2"><Select value={projectId} onValueChange={setProjectId}><SelectTrigger><SelectValue placeholder="Vincular projeto"/></SelectTrigger><SelectContent>{projects.filter(p=>!linked.some((x:any)=>x.id===p.id)).map(p=><SelectItem key={p.id} value={p.id}>{p.projectKey} · {p.name}</SelectItem>)}</SelectContent></Select><Role value={projectRole} set={setProjectRole} values={["OWNER","CONTRIBUTOR","SUPPORT","REVIEWER"]}/><Button disabled={!projectId} onClick={()=>addProject.mutate()}>Vincular</Button></div></section>
    </div></DialogContent></Dialog>
  </div>;
}
function Role({value,set,values}:{value:string;set:(v:string)=>void;values:string[]}){return <Select value={value} onValueChange={set}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent>{values.map(v=><SelectItem key={v} value={v}>{v}</SelectItem>)}</SelectContent></Select>}
