import type { CommonErrorCode } from '@tightlog/common/error-code';
import { errorStatuses } from '@tightlog/worker-utils/request';

export const statuses = errorStatuses<CommonErrorCode>({});
