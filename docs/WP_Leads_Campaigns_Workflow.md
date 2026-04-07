# Workleisure: Leads & Email Campaign Workflow

The Leads and Email Campaigns system provides the Admin team with tools to manage sales leads and execute email marketing campaigns.

## 1. Lead Management

### Admin Routes
| Route | Component | Description |
| :--- | :--- | :--- |
| `/admin/leads` | `AdminLeadsManagement` | Lead pipeline with list view, filtering, and status tracking |
| `/admin/leads/:id` | `AdminLeadDetail` | Individual lead details and conversation history |

### Workflow
1. **Capture:** Leads are created from public enquiries, referral submissions, or manual admin entry.
2. **Tracking:** Admins can update lead status, add notes, and track interactions.
3. **Conversion:** When a lead converts (e.g., Entity registers), the lead is marked as converted with a link to the resulting entity.

## 2. Email Campaigns

### Admin Routes
| Route | Component | Description |
| :--- | :--- | :--- |
| `/admin/email-campaigns` | `AdminCampaignHistory` | Campaign history with delivery stats and open rates |
| `/admin/email-campaigns/create` | `AdminCampaignCreate` | Campaign builder with audience targeting and template selection |

### Workflow
1. **Create:** Admin selects audience segment, email template, subject line, and schedule.
2. **Send:** Campaign is dispatched to the selected audience.
3. **Track:** Campaign history shows delivery status, open rates, and engagement metrics.
