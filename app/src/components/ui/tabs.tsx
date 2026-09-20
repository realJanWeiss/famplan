import { Tabs as BaseTabs } from "@base-ui/react/tabs";
import { forwardRef, type ComponentPropsWithoutRef } from "react";
import { styledClassName } from "./styled-class-name";
import styles from "./tabs.module.css";

export type TabsRootProps = ComponentPropsWithoutRef<typeof BaseTabs.Root>;
export type TabsListProps = ComponentPropsWithoutRef<typeof BaseTabs.List>;
export type TabsTabProps = ComponentPropsWithoutRef<typeof BaseTabs.Tab>;
export type TabsPanelProps = ComponentPropsWithoutRef<typeof BaseTabs.Panel>;

const TabsList = forwardRef<HTMLDivElement, TabsListProps>(function TabsList(
  { className, ...props },
  ref,
) {
  return <BaseTabs.List ref={ref} className={styledClassName(styles.list, className)} {...props} />;
});

const TabsTab = forwardRef<HTMLElement, TabsTabProps>(function TabsTab(
  { className, ...props },
  ref,
) {
  return <BaseTabs.Tab ref={ref} className={styledClassName(styles.tab, className)} {...props} />;
});

export const Tabs = {
  Root: BaseTabs.Root,
  List: TabsList,
  Tab: TabsTab,
  Panel: BaseTabs.Panel,
};
