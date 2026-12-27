import { ChevronDown } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { DEFAULT_REPLY_MINUTES, MAX_REPLY_MINUTES, replyIssue, replySummary, withReplyBranches } from "@/lib/yimy/replyHandling";
import { BranchRows, Field } from "./Fields";

export default function ReplyHandling({ node, ctx, setBranchTarget }) {
  const { config } = node;
  const mode = config.invalidReplyMode || "repeat";
  const limit = config.maxInvalidReplies;
  const menu = node.type === "choices";
  const minutes = config.timeoutMinutes ?? DEFAULT_REPLY_MINUTES;
  const issue = replyIssue(node);

  function change(patch) {
    const next = withReplyBranches(node, patch);
    ctx.update({ config:next.config, branches:next.branches });
  }

  return <section className="space-y-3 border-t pt-4">
    <details key={node.id} className="group rounded-xl border bg-card">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 p-3">
        <span>
          <span className="block text-xs font-semibold">Advanced reply handling</span>
          <span className="mt-1 block text-[11px] text-muted-foreground">{replySummary(config)}</span>
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground group-open:rotate-180" />
      </summary>
      <div className="space-y-3 border-t p-3">
        <Field label="When a reply is invalid" hint={menu
          ? "Applies when the reply does not match an option number."
          : "Applies when the answer fails the selected type or validation rule."}>
          <select className="h-9 w-full rounded-lg border bg-background px-2 text-xs"
            aria-label="When a reply is invalid" value={mode}
            onChange={event => change({invalidReplyMode:event.target.value})}>
            <option value="repeat">{menu ? "Repeat the menu" : "Repeat the question"}</option>
            <option value="message">Send retry message only</option>
            <option value="branch">Go to another step immediately</option>
          </select>
        </Field>
        {mode === "branch" ?
          <BranchRows node={node} nodes={ctx.nodes} only={["invalid"]} onTarget={setBranchTarget} /> :
          <>
            <Field label="Retry message" hint={mode === "message" ?
              "Required. The same step waits for another reply." :
              menu ? "Optional. Leave blank to repeat just the menu." :
              "Sent before the question. A blank message uses “Please try again.”"}>
              <Textarea aria-label="Retry message" className="text-xs" rows={2} value={config.retryMessage ?? ""}
                placeholder={menu ? "Please reply with an option number." : "Please try again."}
                onChange={event => change({retryMessage:event.target.value})} />
            </Field>
            <div className="flex items-center justify-between gap-3 border-t pt-3">
              <span className="text-[11px] font-semibold">Limit invalid replies</span>
              <Switch aria-label="Limit invalid replies" checked={limit != null}
                onCheckedChange={checked => change({maxInvalidReplies:checked ? 3 : undefined})} />
            </div>
            {limit != null && <>
              <Field label="Maximum invalid replies" hint="A limit of 3 sends the first two retries, then follows the branch on the third invalid reply.">
                <Input aria-label="Maximum invalid replies" className="h-8 w-24 text-xs" type="number" min={1}
                  value={limit} onChange={event => change({maxInvalidReplies:numberValue(event)})} />
              </Field>
              <BranchRows node={node} nodes={ctx.nodes} only={["retry_limit"]} onTarget={setBranchTarget} />
            </>}
          </>}
        <div className="border-t pt-3">
          <Field label="Wait for a reply" hint="Each retry restarts the timer. Without a no-reply destination, the run ends when time expires.">
            <div className="flex items-center gap-2 text-xs">
              <Input aria-label="Wait for a reply in minutes" type="number" min={1} max={MAX_REPLY_MINUTES}
                className="h-8 w-24 text-xs" value={minutes}
                onChange={event => change({timeoutMinutes:numberValue(event)})} />
              minutes
            </div>
          </Field>
        </div>
      </div>
    </details>
    {issue && <p role="alert" className="text-xs text-amber-800">{issue}</p>}
  </section>;
}

function numberValue(event) {
  return event.target.value === "" ? "" : Number(event.target.value);
}
