import css from "./DetailSkeleton.module.css";
import { DetailTop } from "./DetailTop";

const Block = ({ width, height }: { width: number; height: number }) => (
  <span className={css.block} style={{ width, height }} />
);

/** A title's page in a browser before it is in, in the shape it will have. */
export function DetailSkeleton() {
  return (
    <div className={css.page} aria-hidden>
      <DetailTop
        hero={
          <div className={css.stack}>
            <Block width={72} height={14} />
            <Block width={420} height={56} />
            <Block width={260} height={18} />
          </div>
        }
        overview={
          <div className={css.stack}>
            <Block width={520} height={16} />
            <Block width={440} height={16} />
          </div>
        }
        primary={<Block width={168} height={50} />}
        actions={
          <>
            <Block width={124} height={50} />
            <Block width={124} height={50} />
          </>
        }
      />
    </div>
  );
}
