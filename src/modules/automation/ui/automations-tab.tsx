import { useCallback, useEffect, useState } from "react";
import type { useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../../../../server.ts";
import type { useStrings } from "../../../../i18n.ts";
import type { Project } from "../../../../model.ts";
import type { Overview } from "./run-panel.tsx";
import { PipelineForm } from "../../../../components/pipeline-form.tsx";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";

type Strings = ReturnType<typeof useStrings>;
type Rpc = ReturnType<typeof useRpc<typeof rpcContract>>;

export function AutomationsTab({
  clientId,
  projectIds,
  client,
  t,
  rpc,
  onMembershipChange,
}: {
  clientId: string;
  projectIds: string[];
  client?: {
    name?: string;
    directAccountId?: string;
    directClientLogin?: string;
    campaignIds?: number[];
    campaignNameContains?: string;
    profile?: NonNullable<Project["pipeline"]>["profile"];
    links?: { site?: string };
  };
  t: Strings;
  rpc: Rpc;
  onMembershipChange?: () => void;
}) {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [allProjects, setAllProjects] = useState<Project[]>([]);
  const [clients, setClients] = useState<Array<{ id: string; name: string }>>([]);
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [moveTargets, setMoveTargets] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [runningKey, setRunningKey] = useState<string | null>(null);

  const load = useCallback(() => {
    if (projectIds.length > 0) {
      rpc.call("overview", {}).then(
        (res) => setOverview((res as Overview | undefined) ?? { days: [], projects: [] }),
        (err) => setError(String(err)),
      );
      rpc.call("projects.list", null).then(
        (res) => setAllProjects(Array.isArray(res) ? (res as Project[]) : []),
        () => {},
      );
      void Promise.resolve(
        (rpc as unknown as { call: (m: string, a: unknown) => Promise<unknown> }).call(
          "clients.list",
          {},
        ),
      ).then(
        (res) =>
          setClients(
            Array.isArray(res)
              ? (
                  res as Array<{ id?: string; name?: string; client?: { id: string; name: string } }>
                )
                  .map((r) => r.client ?? (r.id ? { id: r.id, name: r.name ?? r.id } : null))
                  .filter((c): c is { id: string; name: string } => c !== null)
              : [],
          ),
        () => {},
      );
    } else {
      setOverview({ days: [], projects: [] });
    }
  }, [rpc, projectIds.length]);

  useEffect(() => {
    load();
  }, [load]);

  if (error) {
    return <p className="dq-error">{error}</p>;
  }

  if (!overview) {
    return <Skeleton className="dq-skel" />;
  }

  const projects = overview.projects.filter((p) => projectIds.includes(p.projectId));

  const handleRun = (projectId: string, jobId: string) => {
    const key = `${projectId}:${jobId}`;
    setRunningKey(key);
    rpc.call("run", { projectId, jobId }).then(
      () => {
        setRunningKey(null);
        load();
      },
      (err) => {
        setRunningKey(null);
        setError(String(err));
      },
    );
  };

  return (
    <div className="dq-stack">
      <div className="dq-row-between">
        <span className="dq-sub">{t.clientTabAutomations}</span>
        <Button size="sm" variant="outline" onClick={() => setCreating((v) => !v)}>
          {creating ? "×" : `+ ${t.project}`}
        </Button>
      </div>

      {creating ? (
        <PipelineForm
          t={t}
          rpc={rpc}
          clientId={clientId}
          prefill={
            client
              ? {
                  accountId: client.directAccountId,
                  clientLogin: client.directClientLogin,
                  campaignIds: client.campaignIds,
                  campaignNameContains: client.campaignNameContains,
                  site: client.profile?.site || client.links?.site,
                  title: client.name,
                  profile: client.profile,
                }
              : undefined
          }
          onSaved={() => {
            setCreating(false);
            onMembershipChange?.();
            load();
          }}
        />
      ) : null}

      {projects.length === 0 ? (
        <section className="dq-empty">
          <p>{t.noAutomations}</p>
        </section>
      ) : null}

      {projects.map((project) => {
        const fullProject = allProjects.find((p) => p.id === project.projectId);
        const otherClients = clients.filter((c) => c.id !== clientId);
        const moveTarget = moveTargets[project.projectId] ?? otherClients[0]?.id ?? "";

        return (
          <section key={project.projectId} className="dq-card">
            <div className="dq-row-between">
              <h3>{project.title}</h3>
              <div className="dq-row">
                {fullProject?.pipeline ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setEditingId((prev) =>
                        prev === project.projectId ? null : project.projectId,
                      )
                    }
                  >
                    {editingId === project.projectId ? "×" : t.project}
                  </Button>
                ) : null}
                <Switch
                  checked={project.enabled}
                  aria-label={project.title}
                  onCheckedChange={(enabled) => {
                    void rpc
                      .call("projects.setEnabled", { projectId: project.projectId, enabled })
                      .then(
                        () => {
                          onMembershipChange?.();
                          load();
                        },
                        (err) => setError(String(err)),
                      );
                  }}
                />
              </div>
            </div>

            {editingId === project.projectId && fullProject?.pipeline ? (
              <PipelineForm
                t={t}
                rpc={rpc}
                project={fullProject}
                onSaved={() => {
                  setEditingId(null);
                  load();
                }}
              />
            ) : null}

            {otherClients.length > 0 ? (
              <div className="dq-row">
                <select
                  className="dq-select"
                  value={moveTarget}
                  onChange={(e) =>
                    setMoveTargets((prev) => ({
                      ...prev,
                      [project.projectId]: e.target.value,
                    }))
                  }
                >
                  {otherClients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!moveTarget}
                  onClick={() => {
                    void (
                      rpc as unknown as { call: (m: string, a: unknown) => Promise<unknown> }
                    )
                      .call("clients.linkProject", {
                        clientId: moveTarget,
                        projectId: project.projectId,
                      })
                      .then(
                        () => {
                          onMembershipChange?.();
                          load();
                        },
                        (err) => setError(String(err)),
                      );
                  }}
                >
                  {t.save}
                </Button>
              </div>
            ) : null}

            <div className="dq-stack">
              {project.jobs.map((job) => {
                const key = `${project.projectId}:${job.jobId}`;
                const legacyJob = fullProject?.jobs?.find((j) => j.id === job.jobId);
                return (
                  <div key={job.jobId} className="dq-row-between">
                    <div>
                      <strong>
                        {(job as { title?: string; label?: string }).title ??
                          (job as { label?: string }).label ??
                          job.jobId}
                      </strong>
                      {(job as { summary?: string }).summary ? (
                        <p className="dq-sub">{(job as { summary?: string }).summary}</p>
                      ) : null}
                    </div>
                    <div className="dq-row">
                      {legacyJob && fullProject ? (
                        <Switch
                          checked={legacyJob.enabled}
                          aria-label={`${job.jobId} enabled`}
                          onCheckedChange={(checked) => {
                            rpc
                              .call("projects.setEnabled", {
                                projectId: project.projectId,
                                jobId: job.jobId,
                                enabled: checked,
                              })
                              .then(() => load(), (err) => setError(String(err)));
                          }}
                        />
                      ) : null}
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={runningKey === key}
                        onClick={() => handleRun(project.projectId, job.jobId)}
                      >
                        {runningKey === key ? t.running : t.runNow}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
