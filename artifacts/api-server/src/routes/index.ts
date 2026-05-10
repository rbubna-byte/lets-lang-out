import { Router, type IRouter } from "express";
import healthRouter from "./health";
import conversationRouter from "./conversation";
import grammarRouter from "./grammar";

const router: IRouter = Router();

router.use(healthRouter);
router.use(conversationRouter);
router.use(grammarRouter);

export default router;
