import { APP_NAME } from '../../api/client';

export function Brand() {
  return (
    <span className="brand">
      <span aria-hidden="true" className="brand-mark"><span /></span>
      <span>{APP_NAME}</span>
    </span>
  );
}
