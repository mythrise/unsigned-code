import { Button } from "@opencode-ai/ui/button"
import { useDialog } from "@opencode-ai/ui/context/dialog"
import { Dialog } from "@opencode-ai/ui/dialog"
import { List, type ListRef } from "@opencode-ai/ui/list"
import { Tag } from "@opencode-ai/ui/tag"
import { Tooltip } from "@opencode-ai/ui/tooltip"
import { type Component, Show } from "solid-js"
import { useLocal } from "@/context/local"
import { ModelTooltip } from "./model-tooltip"
import { useLanguage } from "@/context/language"
import { useLocation, useNavigate } from "@solidjs/router"
import { openUnsignedResource } from "@/utils/unsigned-navigation"

type ModelState = ReturnType<typeof useLocal>["model"]

export const DialogSelectModelUnpaid: Component<{ model?: ModelState }> = (props) => {
  const local = useLocal()
  const model = props.model ?? local.model
  const dialog = useDialog()
  const language = useLanguage()
  const navigate = useNavigate()
  const location = useLocation()

  const openAccount = () => {
    openUnsignedResource(navigate, location, "keys")
    dialog.close()
  }
  const freeModels = () =>
    model.list().filter((item) => item.provider.id === "unsigned" && item.cost?.input === 0 && item.cost?.output === 0)

  let listRef: ListRef | undefined
  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") return
    listRef?.onKeyDown(e)
  }

  return (
    <Dialog
      title={language.t("dialog.model.select.title")}
      class="overflow-y-auto [&_[data-slot=dialog-body]]:overflow-visible [&_[data-slot=dialog-body]]:flex-none"
    >
      <Show when={freeModels().length > 0}>
        <div class="flex flex-col gap-3 px-2.5" onKeyDown={handleKeyDown}>
          <div class="text-14-medium text-text-base px-2.5">{language.t("dialog.model.unpaid.freeModels.title")}</div>
          <List
            class="px-3 [&_[data-slot=list-scroll]]:overflow-visible"
            ref={(ref) => (listRef = ref)}
            items={freeModels}
            current={model.current()}
            key={(x) => `${x.provider.id}:${x.id}`}
            itemWrapper={(item, node) => (
              <Tooltip
                class="w-full"
                placement="right-start"
                gutter={12}
                value={<ModelTooltip model={item} latest={item.latest} free />}
              >
                {node}
              </Tooltip>
            )}
            onSelect={(x) => {
              model.set(x ? { modelID: x.id, providerID: x.provider.id } : undefined, {
                recent: true,
              })
              dialog.close()
            }}
          >
            {(i) => (
              <div class="w-full flex items-center gap-x-2.5">
                <span>{i.name}</span>
                <Tag>{language.t("model.tag.free")}</Tag>
                <Show when={i.latest}>
                  <Tag>{language.t("model.tag.latest")}</Tag>
                </Show>
              </div>
            )}
          </List>
        </div>
      </Show>
      <div class="px-1.5 pb-1.5">
        <div class="w-full rounded-sm border border-border-weak-base bg-surface-raised-base">
          <div class="w-full flex flex-col items-start gap-4 px-1.5 pt-4 pb-4">
            <div class="px-2 text-14-medium text-text-base">登录 unassigned 账户</div>
            <p class="px-2 text-13-regular text-text-weak">登录后会自动选用该账户唯一的内置密钥。</p>
            <Button variant="ghost" class="w-full justify-start px-[11px] py-3.5 text-14-medium" onClick={openAccount}>
              前往账户与额度
            </Button>
          </div>
        </div>
      </div>
    </Dialog>
  )
}
